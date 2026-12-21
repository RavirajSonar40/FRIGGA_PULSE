import { Monitor } from '../modules/monitors/monitor.model.js';
import { Incident } from '../modules/incidents/incident.model.js';
import { HealthCheck } from '../modules/health-checks/healthCheck.model.js';
import { evaluateState } from './stateEvaluator.js';

function conflict() {
  return Object.assign(new Error('Monitor configuration changed during persistence'), { status: 409 });
}

export async function stageObservation(monitor, version, result) {
  const check = new HealthCheck({ ...result, monitorId: monitor.id, analyticsCommitted: false });
  await check.validate();
  if (monitor.lastCheckedAt && check.checkedAt < monitor.lastCheckedAt) throw conflict();
  const { state, transition } = evaluateState(monitor, check);
  if (transition) {
    const existing = await Incident.findOne({ monitorId: monitor.id, status: 'OPEN' }).select('_id').lean();
    transition.incidentId = existing?._id ?? (transition.type === 'open' ? check._id : null);
  }
  const pending = {
    check: check.toObject(),
    state: {
      ...state, lastCheckedAt: check.checkedAt, lastResponseTimeMs: check.responseTimeMs,
      lastStatusCode: check.statusCode, lastCheckSuccess: check.success, lastCheckSlow: check.isSlow,
      lastErrorType: check.errorType, nextCheckAt: new Date(check.checkedAt.getTime() + monitor.intervalSeconds * 1000),
    },
    transition,
  };
  const staged = await Monitor.findOneAndUpdate({ ...version, pendingObservation: null }, { $set: { pendingObservation: pending } });
  if (!staged) throw conflict();
  return pending;
}

async function applyIncident(monitorId, transition) {
  if (!transition?.incidentId) return;
  const { incidentId, type } = transition;
  if (type === 'open') {
    try {
      await Incident.updateOne({ _id: incidentId }, {
        $setOnInsert: { monitorId, status: 'OPEN', reason: transition.reason, startedAt: transition.startedAt, detectedAt: transition.detectedAt,
          createdAt: new Date(), updatedAt: new Date() },
      }, { upsert: true, timestamps: false });
    } catch (error) {
      if (error.code !== 11000 || !await Incident.exists({ monitorId, status: 'OPEN' })) throw error;
    }
    return;
  }
  const incident = await Incident.findOne({ _id: incidentId, monitorId, status: 'OPEN' });
  if (!incident) return;
  await Incident.updateOne({ _id: incidentId, monitorId, status: 'OPEN' }, {
    $set: { status: 'RESOLVED', recoveredAt: transition.recoveredAt, resolvedAt: transition.resolvedAt,
      downtimeSeconds: Math.max(0, (new Date(transition.recoveredAt) - incident.startedAt) / 1000) },
  });
}

export async function applyPendingObservation(monitor, pending = monitor.pendingObservation) {
  if (!pending) return null;
  const checkId = pending.check._id;
  let check = await HealthCheck.findById(checkId);
  if (!check) {
    try { check = await HealthCheck.create({ ...pending.check, analyticsCommitted: false }); }
    catch (error) {
      if (error.code !== 11000) throw error;
      check = await HealthCheck.findById(checkId);
      if (!check) throw error;
    }
  }
  const filter = { _id: monitor._id, __v: monitor.__v, 'pendingObservation.check._id': checkId };
  if (!pending.applied) {
    await applyIncident(monitor._id, pending.transition);
    const applied = await Monitor.updateOne(filter, { $set: { ...pending.state, 'pendingObservation.applied': true } });
    if (!applied.matchedCount) throw conflict();
  }
  // Only publish a sample after the monitor and incident transition have been applied.
  await HealthCheck.updateOne({ _id: checkId, monitorId: monitor._id }, { $set: { analyticsCommitted: true } });
  const cleared = await Monitor.updateOne(filter, { $set: { pendingObservation: null } });
  if (!cleared.matchedCount) throw conflict();
  return check;
}

export async function reconcilePendingObservation(id) {
  const monitor = await Monitor.findById(id).select('+pendingObservation');
  if (!monitor) return null;
  return applyPendingObservation(monitor);
}
