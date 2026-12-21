import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { env } from '../../src/config/env.js';
import { createApp } from '../../src/app.js';
import { initializeIndexes } from '../../src/config/database.js';
import { Monitor } from '../../src/modules/monitors/monitor.model.js';
import { HealthCheck } from '../../src/modules/health-checks/healthCheck.model.js';
import { Incident } from '../../src/modules/incidents/incident.model.js';
import { createMonitoringEngine } from '../../src/monitoring/monitoringEngine.js';

const databaseName = `pulse_test_${randomUUID().replaceAll('-', '')}`;
let ownerId;
let foreignId;
let ownerCookie;
let foreignCookie;
let engine;
let app;

function observation(overrides = {}) {
  return { success: true, isSlow: false, statusCode: 200, responseTimeMs: 12, errorType: null, errorMessage: null, checkedAt: new Date(), ...overrides };
}

function controlledChecker() {
  const jobs = [];
  const checker = vi.fn((monitor, { signal }) => new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    jobs.push({ id: monitor.id, signal, finish: (result = observation()) => {
      signal.removeEventListener('abort', abort);
      resolve(result);
    } });
  }));
  return { checker, jobs };
}

function setupEngine(options = {}) {
  engine = createMonitoringEngine({ maxConcurrency: 2, pollIntervalMs: 60000, onError: vi.fn(), ...options });
  app = createApp({ monitoringEngine: engine });
  return engine;
}

async function monitor(changes = {}) {
  return Monitor.create({ userId: ownerId, name: 'API', url: 'https://example.com/health', ...changes });
}

function client(cookie = ownerCookie) {
  return {
    post: path => request(app).post(path).set('Cookie', cookie),
    get: path => request(app).get(path).set('Cookie', cookie),
    patch: path => request(app).patch(path).set('Cookie', cookie),
    delete: path => request(app).delete(path).set('Cookie', cookie),
  };
}

beforeAll(async () => {
  await mongoose.connect(env.MONGODB_URI, { dbName: databaseName, serverSelectionTimeoutMS: 5000 });
  if (mongoose.connection.name !== databaseName) throw new Error('Unexpected integration database');
  await initializeIndexes();
  const authApp = createApp();
  const a = await request(authApp).post('/api/auth/register').send({ name: 'Monitor Owner', email: 'owner@example.test', password: 'test-password-123' });
  const b = await request(authApp).post('/api/auth/register').send({ name: 'Other Owner', email: 'other@example.test', password: 'test-password-123' });
  expect(a.status).toBe(201);
  expect(b.status).toBe(201);
  ownerId = a.body.user.id;
  foreignId = b.body.user.id;
  ownerCookie = a.headers['set-cookie'][0].split(';')[0];
  foreignCookie = b.headers['set-cookie'][0].split(';')[0];
}, 20000);

beforeEach(async () => {
  if (engine) await engine.stop();
  engine = undefined;
  if (mongoose.connection.name !== databaseName) throw new Error('Unexpected integration database');
  await Promise.all([Monitor.deleteMany({}), HealthCheck.deleteMany({}), Incident.deleteMany({})]);
});

afterAll(async () => {
  if (engine) await engine.stop();
  vi.restoreAllMocks();
  try {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === databaseName) await mongoose.connection.dropDatabase();
  } finally { await mongoose.disconnect(); }
}, 20000);

describe('Monitoring worker and persistence', () => {
  it('persists observations, retention and completion-based metadata while applying confirmed availability', async () => {
    const target = await monitor({ status: 'UNKNOWN', consecutiveFailures: 2, consecutiveSuccesses: 1 });
    const result = observation({ isSlow: true, responseTimeMs: 600 });
    setupEngine({ checker: vi.fn().mockResolvedValue(result) });
    const check = await engine.manual(ownerId, target.id);
    expect(await HealthCheck.countDocuments({ monitorId: target.id })).toBe(1);
    expect(check).toMatchObject({ success: true, isSlow: true, statusCode: 200 });
    expect(check.expiresAt.getTime() - check.checkedAt.getTime()).toBe(env.HEALTH_CHECK_RETENTION_DAYS * 86400000);
    const updated = await Monitor.findById(target.id);
    expect(updated.toObject()).toMatchObject({ status: 'DEGRADED', consecutiveFailures: 0, consecutiveSuccesses: 0,
      lastCheckSuccess: true, lastCheckSlow: true, lastResponseTimeMs: 600, lastStatusCode: 200, lastErrorType: null });
    expect(updated.lastCheckedAt.getTime()).toBe(check.checkedAt.getTime());
    expect(updated.nextCheckAt.getTime()).toBe(check.checkedAt.getTime() + target.intervalSeconds * 1000);
    expect(await Incident.countDocuments()).toBe(0);
  });

  it('returns target HTTP 503 as a persisted successful API operation', async () => {
    setupEngine({ checker: vi.fn().mockResolvedValue(observation({ success: false, statusCode: 503, errorType: 'HTTP_ERROR', errorMessage: 'Unexpected HTTP status' })) });
    const target = await monitor();
    const response = await client().post(`/api/monitors/${target.id}/check`).send({});
    expect(response.status).toBe(201);
    expect(response.body.check).toMatchObject({ success: false, statusCode: 503, errorType: 'HTTP_ERROR' });
    expect((await Monitor.findById(target.id)).status).toBe('UNKNOWN');
    expect((await Monitor.findById(target.id)).lastCheckSuccess).toBe(false);
  });

  it('keeps a durable fallback schedule if metadata persistence fails after history insert', async () => {
    const target = await monitor();
    const checker = vi.fn().mockResolvedValue(observation());
    setupEngine({ checker });
    const realUpdate = Monitor.updateOne.bind(Monitor);
    const spy = vi.spyOn(Monitor, 'updateOne').mockImplementationOnce((...args) => realUpdate(...args)).mockRejectedValueOnce(new Error('write failed'));
    try {
      await expect(engine.manual(ownerId, target.id)).rejects.toThrow('write failed');
      expect(await HealthCheck.countDocuments({ monitorId: target.id })).toBe(1);
      expect((await Monitor.findById(target.id)).nextCheckAt.getTime()).toBeGreaterThan(Date.now());
      expect(engine.activeCount()).toBe(0);
      engine.start({ schedulerEnabled: true });
      await engine.poll();
      expect(checker).toHaveBeenCalledTimes(1);
    } finally { spy.mockRestore(); }
  });

  it('releases resources after checker failure without writing target outage records', async () => {
    setupEngine({ maxConcurrency: 1, checker: vi.fn().mockRejectedValueOnce(new Error('internal failure')).mockResolvedValue(observation()) });
    const target = await monitor();
    await expect(engine.manual(ownerId, target.id)).rejects.toThrow('internal failure');
    expect(engine.activeCount()).toBe(0);
    expect(await HealthCheck.countDocuments()).toBe(0);
    await expect(engine.manual(ownerId, target.id)).resolves.toMatchObject({ success: true });
  });

  it('does not perform HTTP work if the initial reservation write fails', async () => {
    const checker = vi.fn().mockResolvedValue(observation());
    setupEngine({ checker });
    const target = await monitor();
    const spy = vi.spyOn(Monitor, 'updateOne').mockRejectedValueOnce(new Error('reservation failed'));
    try {
      await expect(engine.manual(ownerId, target.id)).rejects.toThrow('reservation failed');
      expect(checker).not.toHaveBeenCalled();
      expect(engine.activeCount()).toBe(0);
    } finally { spy.mockRestore(); }
  });
});

describe('Scheduler and capacity', () => {
  it('selects oldest due monitors, limits work and ignores future and paused targets', async () => {
    const { checker, jobs } = controlledChecker();
    setupEngine({ maxConcurrency: 2, checker });
    const oldest = await monitor({ nextCheckAt: new Date(Date.now() - 90000) });
    const next = await monitor({ nextCheckAt: new Date(Date.now() - 60000) });
    const third = await monitor({ nextCheckAt: new Date(Date.now() - 30000) });
    await monitor({ nextCheckAt: new Date(Date.now() + 60000) });
    await monitor({ nextCheckAt: new Date(Date.now() - 120000), isPaused: true });
    engine.start({ schedulerEnabled: true });
    await engine.poll();
    await vi.waitFor(() => expect(jobs).toHaveLength(2));
    expect(jobs.map(job => job.id).sort()).toEqual([oldest.id, next.id].sort());
    expect(engine.activeCount()).toBe(2);
    await expect(engine.manual(ownerId, oldest.id)).rejects.toMatchObject({ status: 409 });
    await expect(engine.manual(ownerId, third.id)).rejects.toMatchObject({ status: 429 });
    jobs[0].finish();
    await vi.waitFor(() => expect(engine.activeCount()).toBe(1));
    await engine.poll();
    await vi.waitFor(() => expect(jobs).toHaveLength(3));
    expect(jobs[2].id).toBe(third.id);
    jobs.slice(1).forEach(job => job.finish());
    await vi.waitFor(() => expect(engine.activeCount()).toBe(0));
    expect(await HealthCheck.countDocuments()).toBe(3);
  });

  it('does not replay missed historical intervals after restart', async () => {
    const checker = vi.fn().mockResolvedValue(observation());
    setupEngine({ checker });
    const target = await monitor({ nextCheckAt: new Date(Date.now() - 86400000) });
    engine.start({ schedulerEnabled: true });
    await engine.poll();
    await vi.waitFor(() => expect(engine.activeCount()).toBe(0));
    expect(await HealthCheck.countDocuments({ monitorId: target.id })).toBe(1);
    await engine.poll();
    expect(checker).toHaveBeenCalledTimes(1);
  });

  it('recovers after a scheduler database error and avoids overlapping polls', async () => {
    const onError = vi.fn();
    setupEngine({ checker: vi.fn().mockResolvedValue(observation()), onError });
    await monitor();
    const realFind = Monitor.find.bind(Monitor);
    const failing = {
      sort: () => failing, limit: () => failing, select: () => failing,
      lean: () => Promise.reject(new Error('database failure')),
    };
    const spy = vi.spyOn(Monitor, 'find').mockImplementationOnce(() => failing).mockImplementation((...args) => realFind(...args));
    try {
      engine.start({ schedulerEnabled: true });
      await Promise.all([engine.poll(), engine.poll(), engine.poll()]);
      expect(onError).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenCalledTimes(1);
      await engine.poll();
      await vi.waitFor(() => expect(engine.activeCount()).toBe(0));
      expect(await HealthCheck.countDocuments()).toBe(1);
    } finally { spy.mockRestore(); }
  });

  it('does not start polling on app import or when disabled', async () => {
    const checker = vi.fn().mockResolvedValue(observation());
    setupEngine({ checker });
    await monitor();
    await engine.poll();
    engine.start({ schedulerEnabled: false });
    await engine.poll();
    expect(checker).not.toHaveBeenCalled();
  });

  it('gracefully stops new work and cancels in-flight jobs', async () => {
    const { checker, jobs } = controlledChecker();
    setupEngine({ checker });
    const target = await monitor();
    const job = engine.manual(ownerId, target.id);
    const rejected = expect(job).rejects.toMatchObject({ status: 409 });
    await vi.waitFor(() => expect(jobs).toHaveLength(1));
    await engine.stop();
    await rejected;
    expect(jobs[0].signal.aborted).toBe(true);
    expect(engine.activeCount()).toBe(0);
    await expect(engine.manual(ownerId, target.id)).rejects.toMatchObject({ status: 503 });
    expect(await HealthCheck.countDocuments()).toBe(0);
  });
});

describe('Lifecycle coordination and API security', () => {
  it('enforces authentication and bidirectional ownership for manual checks and history', async () => {
    setupEngine({ checker: vi.fn().mockResolvedValue(observation()) });
    const target = await monitor();
    const other = await monitor({ userId: foreignId });
    for (const id of [target.id, other.id]) {
      expect((await request(app).post(`/api/monitors/${id}/check`)).status).toBe(401);
      expect((await request(app).get(`/api/monitors/${id}/checks`)).status).toBe(401);
    }
    for (const [cookie, id] of [[foreignCookie, target.id], [ownerCookie, other.id]]) {
      expect((await client(cookie).post(`/api/monitors/${id}/check`)).status).toBe(404);
      expect((await client(cookie).get(`/api/monitors/${id}/checks`)).status).toBe(404);
    }
    expect((await client().post('/api/monitors/invalid/check')).status).toBe(400);
    expect((await client().get('/api/monitors/invalid/checks')).status).toBe(400);
  });

  it('returns deterministic history pagination, rejects excessive page size and hides unrelated history', async () => {
    setupEngine({ checker: vi.fn().mockResolvedValue(observation()) });
    const target = await monitor();
    const other = await monitor({ userId: foreignId });
    const checkedAt = new Date();
    const records = await HealthCheck.create([
      { ...observation({ checkedAt }), monitorId: target.id },
      { ...observation({ checkedAt }), monitorId: target.id },
      { ...observation({ checkedAt }), monitorId: other.id },
    ]);
    const response = await client().get(`/api/monitors/${target.id}/checks?page=1&limit=1`);
    expect(response.status).toBe(200);
    expect(response.body.pagination).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });
    expect(response.body.checks[0]._id).toBe(records[1].id);
    expect((await client().get(`/api/monitors/${target.id}/checks?limit=101`)).status).toBe(400);
  });

  it('rejects concurrent manual checks and cancels in-flight results when paused', async () => {
    const { checker, jobs } = controlledChecker();
    setupEngine({ checker });
    const target = await monitor();
    const first = client().post(`/api/monitors/${target.id}/check`).then(response => response);
    await vi.waitFor(() => expect(jobs).toHaveLength(1));
    expect((await client().post(`/api/monitors/${target.id}/check`)).status).toBe(409);
    const paused = await client().post(`/api/monitors/${target.id}/pause`);
    expect(paused.status).toBe(200);
    expect(paused.body.monitor.isPaused).toBe(true);
    expect((await first).status).toBe(409);
    expect((await client().post(`/api/monitors/${target.id}/check`)).status).toBe(409);
    expect(await HealthCheck.countDocuments()).toBe(0);
  });

  it('discards stale results from an edited configuration even if a checker ignores cancellation', async () => {
    let finish;
    const checker = vi.fn(() => new Promise(resolve => { finish = resolve; }));
    setupEngine({ checker });
    const target = await monitor();
    const job = engine.manual(ownerId, target.id);
    const rejected = expect(job).rejects.toMatchObject({ status: 409 });
    await vi.waitFor(() => expect(checker).toHaveBeenCalled());
    const update = client().patch(`/api/monitors/${target.id}`).send({ name: 'Changed', intervalSeconds: 60 }).then(response => response);
    await vi.waitFor(() => expect(checker.mock.calls[0][1].signal.aborted).toBe(true));
    finish(observation());
    await rejected;
    expect((await update).status).toBe(200);
    const updated = await Monitor.findById(target.id);
    expect(updated.name).toBe('Changed');
    expect(updated.intervalSeconds).toBe(60);
    expect(updated.lastCheckedAt).toBeNull();
    expect(await HealthCheck.countDocuments()).toBe(0);
  });

  it('prevents checks from starting during deletion and prevents orphaned results', async () => {
    let finish;
    const checker = vi.fn(() => new Promise(resolve => { finish = resolve; }));
    setupEngine({ checker });
    const target = await monitor();
    const job = engine.manual(ownerId, target.id);
    const rejected = expect(job).rejects.toMatchObject({ status: 409 });
    await vi.waitFor(() => expect(checker).toHaveBeenCalled());
    const deleting = client().delete(`/api/monitors/${target.id}`).then(response => response);
    await vi.waitFor(() => expect(checker.mock.calls[0][1].signal.aborted).toBe(true));
    await expect(engine.manual(ownerId, target.id)).rejects.toMatchObject({ status: 409 });
    finish(observation());
    await rejected;
    expect((await deleting).status).toBe(204);
    expect(await Monitor.findById(target.id)).toBeNull();
    expect(await HealthCheck.countDocuments({ monitorId: target.id })).toBe(0);
    await expect(engine.manual(ownerId, target.id)).rejects.toMatchObject({ status: 404 });
  });

  it('waits for a persistence write already in progress before deleting history', async () => {
    setupEngine({ checker: vi.fn().mockResolvedValue(observation()) });
    const target = await monitor();
    const realCreate = HealthCheck.create.bind(HealthCheck);
    let release;
    const createSpy = vi.spyOn(HealthCheck, 'create').mockImplementationOnce(async data => {
      await new Promise(resolve => { release = resolve; });
      return realCreate(data);
    });
    try {
      const job = engine.manual(ownerId, target.id);
      await vi.waitFor(() => expect(release).toBeTypeOf('function'));
      const deleting = client().delete(`/api/monitors/${target.id}`).then(response => response);
      await vi.waitFor(async () => { await expect(engine.manual(ownerId, target.id)).rejects.toMatchObject({ status: 409 }); });
      release();
      await job;
      expect((await deleting).status).toBe(204);
      expect(await HealthCheck.countDocuments({ monitorId: target.id })).toBe(0);
    } finally { createSpy.mockRestore(); }
  });
});
