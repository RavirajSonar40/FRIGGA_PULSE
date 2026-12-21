import * as service from './analytics.service.js';

export async function overview(req, res) {
  res.json(await service.overview(req.user.id, req.validatedQuery.range));
}
export async function monitor(req, res) {
  res.json(await service.monitorAnalytics(req.user.id, req.validatedId, req.validatedQuery.range));
}
export async function latency(req, res) {
  res.json(await service.historicalAnalytics(req.user.id, req.validatedId, req.validatedQuery.range, 'latency'));
}
export async function uptime(req, res) {
  res.json(await service.historicalAnalytics(req.user.id, req.validatedId, req.validatedQuery.range, 'uptime'));
}
