import { env } from '../../config/env.js';

const minute = 60000;
const hour = 60 * minute;
const day = 24 * hour;
const ranges = {
  '1h': { duration: hour, bucketMs: 5 * minute, unit: 'minute', binSize: 5 },
  '24h': { duration: day, bucketMs: hour, unit: 'hour', binSize: 1 },
  '7d': { duration: 7 * day, bucketMs: 6 * hour, unit: 'hour', binSize: 6 },
  '30d': { duration: 30 * day, bucketMs: day, unit: 'day', binSize: 1 },
};

export function timeRange(range, now = new Date(), retentionDays = env.HEALTH_CHECK_RETENTION_DAYS) {
  const settings = ranges[range];
  if (!settings) throw new Error('Unsupported analytics range');
  const requestedStart = new Date(now.getTime() - settings.duration);
  const retainedStart = new Date(now.getTime() - retentionDays * day);
  const start = new Date(Math.max(requestedStart.getTime(), retainedStart.getTime()));
  return { range, requestedStart, start, end: new Date(now), retentionDays, retentionLimited: start > requestedStart, ...settings };
}

export function publicRange(range) {
  const { duration, unit, binSize, ...result } = range;
  return result;
}

export function uptime(successful, eligible) {
  return eligible ? successful / eligible * 100 : null;
}

export function classification(row) {
  if (!row.eligibleChecks) return 'NO_DATA';
  if (row.failedChecks) return 'FAILED';
  if (row.slowChecks) return 'DEGRADED';
  if (row.unclassifiedSuccessfulChecks) return 'UNKNOWN';
  return 'HEALTHY';
}

export function fillBuckets(range, rows, format) {
  const byTime = new Map(rows.map(row => [new Date(row._id).getTime(), row]));
  const buckets = [];
  for (let time = Math.floor(range.start.getTime() / range.bucketMs) * range.bucketMs; time < range.end.getTime(); time += range.bucketMs) {
    const start = Math.max(time, range.start.getTime());
    const end = Math.min(time + range.bucketMs, range.end.getTime());
    buckets.push({ bucketStart: new Date(start), bucketEnd: new Date(end), partial: start !== time || end !== time + range.bucketMs, ...format(byTime.get(time) || {}) });
  }
  return buckets;
}
