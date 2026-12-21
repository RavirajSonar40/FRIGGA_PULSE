import { Monitor } from '../modules/monitors/monitor.model.js';
import { checkHttp } from './httpChecker.js';
import { stageObservation, applyPendingObservation } from './observationPersistence.js';

function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

export async function executeMonitoringJob({ id, userId, scheduled, signal, checker = checkHttp }) {
  if (signal.aborted) throw fail(409, 'Monitoring check cancelled');
  const filter = { _id: id, ...(userId && { userId }) };
  let monitor = await Monitor.findOne(filter).select('+pendingObservation');
  if (!monitor) throw fail(404, 'Monitor not found');
  if (monitor.isPaused) throw fail(409, 'Monitor is paused');
  if (monitor.pendingObservation) {
    const check = await applyPendingObservation(monitor);
    if (scheduled) return check;
    monitor = await Monitor.findOne(filter).select('+pendingObservation');
  }
  if (scheduled && monitor.nextCheckAt > new Date()) return null;
  if (signal.aborted) throw fail(409, 'Monitoring check cancelled');

  const version = { ...filter, __v: monitor.__v, isPaused: false };
  // Reserve a durable fallback slot before networking. A partial write or restart cannot replay the same due slot immediately.
  const fallback = new Date(Date.now() + monitor.timeoutMs + monitor.intervalSeconds * 1000);
  const reservation = await Monitor.updateOne(version, { $set: { nextCheckAt: fallback } });
  if (!reservation.matchedCount) throw fail(409, 'Monitor configuration changed');
  if (signal.aborted) throw fail(409, 'Monitoring check cancelled');

  let result;
  try {
    result = await checker(monitor, { signal });
  } catch (error) {
    if (signal.aborted) throw fail(409, 'Monitoring check cancelled');
    throw error;
  }
  if (signal.aborted) throw fail(409, 'Monitoring check cancelled');

  // Stage the actual observation and deterministic transition before any child writes.
  const pending = await stageObservation(monitor, version, result);
  return applyPendingObservation(monitor, pending);
}
