import * as service from './monitor.service.js';

export async function create(req, res) {
  const monitor = await service.createMonitor(req.user.id, req.validatedBody);
  res.status(201).json({ monitor });
}

export async function list(req, res) {
  res.json(await service.listMonitors(req.user.id, req.validatedQuery));
}

export async function details(req, res) {
  res.json({ monitor: await service.getMonitor(req.user.id, req.validatedId) });
}

export async function update(req, res) {
  res.json({ monitor: await service.updateMonitor(req.user.id, req.validatedId, req.validatedBody) });
}

export async function pause(req, res) {
  res.json({ monitor: await service.setPaused(req.user.id, req.validatedId, true) });
}

export async function resume(req, res) {
  res.json({ monitor: await service.setPaused(req.user.id, req.validatedId, false) });
}

export async function remove(req, res) {
  await service.deleteMonitor(req.user.id, req.validatedId);
  res.sendStatus(204);
}
