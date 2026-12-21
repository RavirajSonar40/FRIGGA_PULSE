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
  res.json({ monitor: await service.updateMonitor(req.user.id, req.validatedId, req.validatedBody, req.app.locals.monitoringEngine) });
}

export async function pause(req, res) {
  res.json({ monitor: await service.setPaused(req.user.id, req.validatedId, true, req.app.locals.monitoringEngine) });
}

export async function resume(req, res) {
  res.json({ monitor: await service.setPaused(req.user.id, req.validatedId, false, req.app.locals.monitoringEngine) });
}

export async function remove(req, res) {
  await service.deleteMonitor(req.user.id, req.validatedId, req.app.locals.monitoringEngine);
  res.sendStatus(204);
}

export async function check(req, res) {
  const check = await req.app.locals.monitoringEngine.manual(req.user.id, req.validatedId);
  res.status(201).json({ check });
}

export async function history(req, res) {
  res.json(await service.listHealthChecks(req.user.id, req.validatedId, req.validatedQuery));
}
