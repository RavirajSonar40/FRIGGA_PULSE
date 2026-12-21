import * as service from './incident.service.js';

export async function list(req, res) {
  res.json(await service.listIncidents(req.user.id, req.validatedQuery));
}

export async function details(req, res) {
  res.json({ incident: await service.getIncident(req.user.id, req.validatedId) });
}

export async function monitorHistory(req, res) {
  res.json(await service.listIncidents(req.user.id, { ...req.validatedQuery, monitorId: req.validatedId }, true));
}
