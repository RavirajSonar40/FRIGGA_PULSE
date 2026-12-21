import { Incident } from './incident.model.js';
import { Monitor } from '../monitors/monitor.model.js';

function notFound() {
  throw Object.assign(new Error('Resource not found'), { status: 404 });
}

function serialize(incident, monitor) {
  return { ...incident, monitor: { _id: monitor._id, name: monitor.name, endpoint: new URL(monitor.url).origin } };
}

const reasonTypes = new Set(['HTTP_ERROR', 'HTTP_REDIRECT', 'TIMEOUT', 'DNS_ERROR', 'CONNECTION_REFUSED', 'CONNECTION_RESET', 'TLS_ERROR', 'NETWORK_ERROR']);

function sanitize(incident, monitor) {
  return serialize({ ...incident, reason: reasonTypes.has(incident.reason) ? incident.reason : 'Target failure' }, monitor);
}

export async function listIncidents(userId, { page, limit, status, sort, monitorId }, requireMonitor = false) {
  const monitors = await Monitor.find({ userId, ...(monitorId && { _id: monitorId }) }).select('_id name url').lean();
  if (requireMonitor && !monitors.length) notFound();
  const byId = new Map(monitors.map(monitor => [String(monitor._id), monitor]));
  const filter = { monitorId: { $in: monitors.map(monitor => monitor._id) }, ...(status && { status }) };
  const direction = sort === 'oldest' ? 1 : -1;
  const [incidents, total] = await Promise.all([
    Incident.find(filter).sort({ startedAt: direction, _id: direction }).skip((page - 1) * limit).limit(limit).lean(),
    Incident.countDocuments(filter),
  ]);
  return { incidents: incidents.map(incident => sanitize(incident, byId.get(String(incident.monitorId)))), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function getIncident(userId, id) {
  const incident = await Incident.findById(id).lean();
  if (!incident) notFound();
  const monitor = await Monitor.findOne({ _id: incident.monitorId, userId }).select('_id name url').lean();
  if (!monitor) notFound();
  return sanitize(incident, monitor);
}
