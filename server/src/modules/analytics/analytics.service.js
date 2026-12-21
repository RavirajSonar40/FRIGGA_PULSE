import { Monitor } from '../monitors/monitor.model.js';
import { HealthCheck } from '../health-checks/healthCheck.model.js';
import { Incident } from '../incidents/incident.model.js';
import { timeRange, publicRange, uptime, classification, fillBuckets } from './analytics.metrics.js';

const targetFailures = ['HTTP_ERROR', 'HTTP_REDIRECT', 'TIMEOUT', 'DNS_ERROR', 'CONNECTION_REFUSED', 'CONNECTION_RESET', 'TLS_ERROR', 'NETWORK_ERROR'];
const success = { $and: [{ $eq: ['$success', true] }, { $gte: ['$statusCode', 200] }, { $lt: ['$statusCode', 300] }] };
const failed = { $and: [{ $eq: ['$success', false] }, { $or: [
  { $in: ['$errorType', targetFailures] },
  { $and: [{ $eq: [{ $ifNull: ['$errorType', null] }, null] }, { $gte: ['$statusCode', 300] }, { $lte: ['$statusCode', 599] }] },
] }] };
const latency = { $cond: [{ $and: [success, { $isNumber: '$responseTimeMs' }, { $gte: ['$responseTimeMs', 0] }] }, '$responseTimeMs', null] };
const count = condition => ({ $sum: { $cond: [condition, 1, 0] } });

function healthGroup(id) {
  return { $group: {
    _id: id, totalChecks: { $sum: 1 }, successfulChecks: count(success), failedChecks: count(failed),
    slowChecks: count({ $and: [success, { $eq: ['$isSlow', true] }] }),
    healthyChecks: count({ $and: [success, { $eq: ['$isSlow', false] }] }),
    successfulLatencySampleCount: count({ $ne: [latency, null] }),
    averageResponseTimeMs: { $avg: latency }, minimumResponseTimeMs: { $min: latency }, maximumResponseTimeMs: { $max: latency },
    percentile: { $percentile: { input: latency, p: [0.95], method: 'approximate' } },
    firstObservationAt: { $min: '$checkedAt' }, lastObservationAt: { $max: '$checkedAt' },
  } };
}

function healthMetrics(row = {}) {
  const totalChecks = row.totalChecks ?? 0;
  const successfulChecks = row.successfulChecks ?? 0;
  const failedChecks = row.failedChecks ?? 0;
  const eligibleChecks = successfulChecks + failedChecks;
  const slowChecks = row.slowChecks ?? 0;
  const healthyChecks = row.healthyChecks ?? 0;
  return {
    totalChecks, eligibleChecks, successfulChecks, failedChecks, slowChecks, healthyChecks,
    unclassifiedSuccessfulChecks: successfulChecks - slowChecks - healthyChecks,
    excludedChecks: totalChecks - eligibleChecks, uptimePercentage: uptime(successfulChecks, eligibleChecks),
    successfulLatencySampleCount: row.successfulLatencySampleCount ?? 0,
    averageResponseTimeMs: row.averageResponseTimeMs ?? null, minimumResponseTimeMs: row.minimumResponseTimeMs ?? null,
    maximumResponseTimeMs: row.maximumResponseTimeMs ?? null, p95ResponseTimeMs: row.percentile?.[0] ?? null,
    firstObservationAt: row.firstObservationAt ?? null, lastObservationAt: row.lastObservationAt ?? null,
  };
}

function pendingIds(monitors, field) {
  return monitors.filter(monitor => monitor.pendingObservation && !monitor.pendingObservation.applied)
    .map(({ pendingObservation: pending }) => {
      if (field === 'check') return pending.check?._id;
      // A continued failure referencing an already committed open incident does not create a new transition.
      if (pending.transition?.type === 'open' && String(pending.transition.incidentId) !== String(pending.check?._id)) return null;
      return pending.transition?.incidentId;
    }).filter(Boolean);
}

function healthMatch(monitors, range) {
  return {
    monitorId: { $in: monitors.map(monitor => monitor._id) },
    checkedAt: { $gte: range.start, $lt: range.end },
    expiresAt: { $gt: range.end },
    analyticsCommitted: { $ne: false },
    _id: { $nin: pendingIds(monitors, 'check') },
  };
}

function within(field, range) {
  return { $and: [{ $gte: [field, range.start] }, { $lt: [field, range.end] }] };
}

function elapsed(start, end) {
  return { $cond: [
    { $and: [{ $eq: [{ $type: start }, 'date'] }, { $eq: [{ $type: end }, 'date'] }] },
    { $max: [0, { $divide: [{ $subtract: [end, start] }, 1000] }] }, null,
  ] };
}

function incidentGroup(id, range) {
  const started = within('$startedAt', range);
  const resolved = { $and: [{ $eq: ['$status', 'RESOLVED'] }, within('$resolvedAt', range)] };
  return { $group: {
    _id: id, currentOpenIncidents: count({ $eq: ['$status', 'OPEN'] }),
    incidentsStartedInRange: count(started), incidentsResolvedInRange: count(resolved),
    averageObservedIncidentDurationSeconds: { $avg: { $cond: [resolved, elapsed('$startedAt', '$recoveredAt'), null] } },
    averageDetectionDelaySeconds: { $avg: { $cond: [started, elapsed('$startedAt', '$detectedAt'), null] } },
    averageRecoveryConfirmationDelaySeconds: { $avg: { $cond: [resolved, elapsed('$recoveredAt', '$resolvedAt'), null] } },
  } };
}

function incidentMetrics(row = {}) {
  return {
    currentOpenIncidents: row.currentOpenIncidents ?? 0,
    incidentsStartedInRange: row.incidentsStartedInRange ?? 0, incidentsResolvedInRange: row.incidentsResolvedInRange ?? 0,
    averageObservedIncidentDurationSeconds: row.averageObservedIncidentDurationSeconds ?? null,
    averageDetectionDelaySeconds: row.averageDetectionDelaySeconds ?? null,
    averageRecoveryConfirmationDelaySeconds: row.averageRecoveryConfirmationDelaySeconds ?? null,
  };
}

async function aggregateIncidents(monitors, range, perMonitor = false) {
  const ids = monitors.map(monitor => monitor._id);
  const match = { monitorId: { $in: ids }, _id: { $nin: pendingIds(monitors, 'incident') }, $or: [
    { status: 'OPEN' }, { startedAt: { $gte: range.start, $lt: range.end } }, { resolvedAt: { $gte: range.start, $lt: range.end } },
  ] };
  const group = incidentGroup(null, range);
  const pipeline = perMonitor ? [{ $match: match }, { $facet: { total: [group], byMonitor: [incidentGroup('$monitorId', range)] } }] : [{ $match: match }, group];
  return Incident.aggregate(pipeline);
}

async function ownedMonitor(userId, id) {
  const monitor = await Monitor.findOne({ _id: id, userId }).select('+pendingObservation').lean();
  if (!monitor) throw Object.assign(new Error('Monitor not found'), { status: 404 });
  return monitor;
}

const metadata = range => ({ effectiveRange: publicRange(range), percentileMethod: 'approximate', uptimeMethod: 'check-based' });

export async function overview(userId, selectedRange, now = new Date()) {
  const range = timeRange(selectedRange, now);
  const monitors = await Monitor.find({ userId }).sort({ createdAt: -1, _id: -1 }).select('+pendingObservation').lean();
  const [health, incidents] = await Promise.all([
    HealthCheck.aggregate([{ $match: healthMatch(monitors, range) }, { $facet: { total: [healthGroup(null)], byMonitor: [healthGroup('$monitorId')] } }]),
    aggregateIncidents(monitors, range, true),
  ]);
  const healthById = new Map((health[0]?.byMonitor || []).map(row => [String(row._id), row]));
  const incidentById = new Map((incidents[0]?.byMonitor || []).map(row => [String(row._id), row]));
  const active = monitors.filter(monitor => !monitor.isPaused);
  const counts = { totalMonitors: monitors.length, activeMonitors: active.length, pausedMonitors: monitors.length - active.length };
  for (const status of ['UP', 'DEGRADED', 'DOWN', 'UNKNOWN']) counts[status.toLowerCase() + 'Monitors'] = active.filter(monitor => monitor.status === status).length;
  return {
    ...metadata(range), ...counts, ...healthMetrics(health[0]?.total[0]), ...incidentMetrics(incidents[0]?.total[0]),
    monitorSummaries: monitors.slice(0, 20).map(monitor => ({
      _id: monitor._id, name: monitor.name, endpoint: new URL(monitor.url).origin, status: monitor.status, isPaused: monitor.isPaused,
      lastCheckSuccess: monitor.lastCheckSuccess ?? null, lastCheckSlow: monitor.lastCheckSlow ?? null, lastErrorType: monitor.lastErrorType ?? null,
      lastResponseTimeMs: monitor.lastResponseTimeMs ?? null, lastCheckedAt: monitor.lastCheckedAt ?? null,
      uptimePercentage: healthMetrics(healthById.get(String(monitor._id))).uptimePercentage,
      currentOpenIncident: (incidentById.get(String(monitor._id))?.currentOpenIncidents ?? 0) > 0,
    })),
    monitorSummaryLimit: 20,
  };
}

export async function monitorAnalytics(userId, id, selectedRange, now = new Date()) {
  const range = timeRange(selectedRange, now);
  const monitor = await ownedMonitor(userId, id);
  const [health, incidents] = await Promise.all([
    HealthCheck.aggregate([{ $match: healthMatch([monitor], range) }, healthGroup(null)]),
    aggregateIncidents([monitor], range),
  ]);
  return { ...metadata(range), ...healthMetrics(health[0]), ...incidentMetrics(incidents[0]), currentOpenIncident: (incidents[0]?.currentOpenIncidents ?? 0) > 0 };
}

export async function historicalAnalytics(userId, id, selectedRange, type, now = new Date()) {
  const range = timeRange(selectedRange, now);
  const monitor = await ownedMonitor(userId, id);
  const rows = await HealthCheck.aggregate([
    { $match: healthMatch([monitor], range) },
    healthGroup({ $dateTrunc: { date: '$checkedAt', unit: range.unit, binSize: range.binSize, timezone: 'UTC' } }),
    { $sort: { _id: 1 } },
  ]);
  return {
    ...metadata(range),
    buckets: fillBuckets(range, rows, row => {
      const metrics = healthMetrics(row);
      if (type === 'latency') return {
        successfulSampleCount: metrics.successfulLatencySampleCount, averageResponseTimeMs: metrics.averageResponseTimeMs,
        minimumResponseTimeMs: metrics.minimumResponseTimeMs, maximumResponseTimeMs: metrics.maximumResponseTimeMs, p95ResponseTimeMs: metrics.p95ResponseTimeMs,
      };
      return {
        totalChecks: metrics.totalChecks, eligibleChecks: metrics.eligibleChecks, healthyChecks: metrics.healthyChecks,
        slowChecks: metrics.slowChecks, failedChecks: metrics.failedChecks, excludedChecks: metrics.excludedChecks,
        unclassifiedSuccessfulChecks: metrics.unclassifiedSuccessfulChecks, uptimePercentage: metrics.uptimePercentage, classification: classification(metrics),
      };
    }),
  };
}
