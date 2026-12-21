import { Monitor } from './monitor.model.js';
import { HealthCheck } from '../health-checks/healthCheck.model.js';
import { Incident } from '../incidents/incident.model.js';
import { env } from '../../config/env.js';
import { validateMonitorUrl } from '../../security/urlValidator.js';
import { createMonitorSchema } from './monitor.validation.js';
import { monitoringEngine } from '../../monitoring/monitoringEngine.js';
import { resetTracking } from '../../monitoring/stateEvaluator.js';
import { reconcilePendingObservation } from '../../monitoring/observationPersistence.js';

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function owned(userId, id) {
  return { _id: id, userId };
}

export async function getMonitor(userId, id) {
  const monitor = await Monitor.findOne(owned(userId, id));
  if (!monitor) fail(404, 'Monitor not found');
  return monitor;
}

export async function createMonitor(userId, configuration) {
  if (await Monitor.countDocuments({ userId }) >= env.MAX_MONITORS_PER_USER) {
    fail(409, `Monitor limit reached (${env.MAX_MONITORS_PER_USER})`);
  }
  const url = await validateMonitorUrl(configuration.url);
  return Monitor.create({ ...configuration, url, userId });
}

export async function listMonitors(userId, { page, limit, search, status, isPaused, sort }) {
  const filter = { userId };
  if (status) filter.status = status;
  if (isPaused !== undefined) filter.isPaused = isPaused;
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(escaped, 'i');
    filter.$or = [{ name: pattern }, { url: pattern }];
  }
  const direction = sort === 'oldest' ? 1 : -1;
  const [monitors, total] = await Promise.all([
    Monitor.find(filter).sort({ createdAt: direction, _id: direction }).skip((page - 1) * limit).limit(limit),
    Monitor.countDocuments(filter),
  ]);
  return { monitors, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function updateMonitor(userId, id, changes, engine = monitoringEngine) {
  await getMonitor(userId, id);
  return engine.coordinate(id, () => applyUpdate(userId, id, changes));
}

async function applyUpdate(userId, id, changes) {
  await reconcilePendingObservation(id);
  const monitor = await getMonitor(userId, id);
  const current = Object.fromEntries(Object.keys(createMonitorSchema.shape).map(field => [field, monitor[field]]));
  const merged = createMonitorSchema.safeParse({ ...current, ...changes });
  if (!merged.success) fail(400, merged.error.issues[0].message);

  if (changes.url !== undefined && changes.url !== monitor.url) {
    changes = { ...changes, url: await validateMonitorUrl(changes.url) };
    if (changes.url !== new URL(monitor.url).href) {
      const [checks, incidents] = await Promise.all([
        HealthCheck.exists({ monitorId: monitor.id }),
        Incident.exists({ monitorId: monitor.id }),
      ]);
      if (checks || incidents) fail(409, 'This monitor has history. Create a new monitor for a different endpoint.');
      monitor.set({
        status: 'UNKNOWN', consecutiveFailures: 0, consecutiveSuccesses: 0,
        firstFailureAt: null, firstRecoveryAt: null, lastCheckedAt: null,
        lastResponseTimeMs: null, lastStatusCode: null, lastCheckSuccess: null,
        lastCheckSlow: null, lastErrorType: null, nextCheckAt: new Date(),
      });
    }
  }

  if (changes.intervalSeconds !== undefined && changes.intervalSeconds !== monitor.intervalSeconds) {
    monitor.nextCheckAt = new Date(Date.now() + changes.intervalSeconds * 1000);
  }
  if (['intervalSeconds', 'timeoutMs', 'latencyThresholdMs', 'failureThreshold', 'recoveryThreshold'].some(key => changes[key] !== undefined && changes[key] !== monitor[key])) {
    monitor.set(resetTracking());
  }
  monitor.set(changes);
  try {
    return await monitor.save();
  } catch (error) {
    if (error.name === 'VersionError' || error.name === 'DocumentNotFoundError') fail(409, 'Monitor changed concurrently. Reload and try again.');
    throw error;
  }
}

export async function setPaused(userId, id, paused, engine = monitoringEngine) {
  const monitor = await getMonitor(userId, id);
  if (monitor.isPaused === paused) return monitor;
  return engine.coordinate(id, () => applyPaused(userId, id, paused));
}

async function applyPaused(userId, id, paused) {
  await reconcilePendingObservation(id);
  const updates = { ...resetTracking(), isPaused: paused, ...(!paused && { nextCheckAt: new Date() }) };
  const monitor = await Monitor.findOneAndUpdate(
    { ...owned(userId, id), isPaused: !paused },
    { $set: updates, $inc: { __v: 1 } },
    { returnDocument: 'after' },
  );
  return monitor ?? getMonitor(userId, id);
}

export async function deleteMonitor(userId, id, engine = monitoringEngine) {
  await getMonitor(userId, id);
  return engine.coordinate(id, () => removeMonitor(userId, id));
}

async function removeMonitor(userId, id) {
  const monitor = await getMonitor(userId, id);
  // Retain the parent until both idempotent child deletions succeed so failures can be retried.
  await HealthCheck.deleteMany({ monitorId: monitor.id });
  await Incident.deleteMany({ monitorId: monitor.id });
  const result = await Monitor.deleteOne(owned(userId, id));
  if (!result.deletedCount) fail(404, 'Monitor not found');
}

export async function listHealthChecks(userId, id, { page, limit }) {
  await getMonitor(userId, id);
  const filter = { monitorId: id };
  const [checks, total] = await Promise.all([
    HealthCheck.find(filter).sort({ checkedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    HealthCheck.countDocuments(filter),
  ]);
  return { checks, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}
