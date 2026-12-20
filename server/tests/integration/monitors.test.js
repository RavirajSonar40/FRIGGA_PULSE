import { randomUUID } from 'node:crypto';
import dns from 'node:dns/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { env } from '../../src/config/env.js';
import { createApp } from '../../src/app.js';
import { initializeIndexes } from '../../src/config/database.js';
import { Monitor } from '../../src/modules/monitors/monitor.model.js';
import { HealthCheck } from '../../src/modules/health-checks/healthCheck.model.js';
import { Incident } from '../../src/modules/incidents/incident.model.js';

const databaseName = `pulse_test_${randomUUID().replaceAll('-', '')}`;
const app = createApp();
const first = request.agent(app);
const second = request.agent(app);
const payload = { name: 'Example API', url: 'https://example.com/health' };
let firstUserId;
let secondUserId;

beforeAll(async () => {
  await mongoose.connect(env.MONGODB_URI, { dbName: databaseName, serverSelectionTimeoutMS: 5000 });
  if (mongoose.connection.name !== databaseName) throw new Error('Unexpected integration database');
  await initializeIndexes();
  vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
  const firstResponse = await first.post('/api/auth/register').send({ name: 'First Owner', email: 'first@example.test', password: 'test-password-123' });
  const secondResponse = await second.post('/api/auth/register').send({ name: 'Second Owner', email: 'second@example.test', password: 'test-password-123' });
  expect(firstResponse.status).toBe(201);
  expect(secondResponse.status).toBe(201);
  firstUserId = firstResponse.body.user.id;
  secondUserId = secondResponse.body.user.id;
}, 20000);

beforeEach(async () => {
  if (mongoose.connection.name !== databaseName) throw new Error('Unexpected integration database');
  await Promise.all([Monitor.deleteMany({}), HealthCheck.deleteMany({}), Incident.deleteMany({})]);
});

afterAll(async () => {
  vi.restoreAllMocks();
  try {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === databaseName) await mongoose.connection.dropDatabase();
  } finally {
    await mongoose.disconnect();
  }
}, 20000);

async function create(agent = first, changes = {}) {
  const response = await agent.post('/api/monitors').send({ ...payload, ...changes });
  expect(response.status).toBe(201);
  return response.body.monitor;
}

async function history(monitorId, type) {
  if (type === 'check') return HealthCheck.create({ monitorId, success: true, responseTimeMs: 20, statusCode: 200, checkedAt: new Date() });
  return Incident.create({ monitorId, reason: 'Failed checks', startedAt: new Date(), detectedAt: new Date() });
}

describe('Monitor management', () => {
  it('creates a monitor owned by the authenticated user with model defaults', async () => {
    const monitor = await create();
    expect(monitor).toMatchObject({ userId: firstUserId, name: payload.name, url: payload.url, method: 'GET',
      intervalSeconds: 30, timeoutMs: 5000, latencyThresholdMs: 500, failureThreshold: 3, recoveryThreshold: 2,
      status: 'UNKNOWN', isPaused: false, consecutiveFailures: 0, consecutiveSuccesses: 0, firstFailureAt: null,
      firstRecoveryAt: null, lastCheckedAt: null, lastResponseTimeMs: null, lastStatusCode: null });
    expect(Math.abs(Date.now() - new Date(monitor.nextCheckAt).getTime())).toBeLessThan(5000);
    expect(await HealthCheck.countDocuments()).toBe(0);
  });

  it('accepts custom validated configuration', async () => {
    const monitor = await create(first, { intervalSeconds: 60, timeoutMs: 8000, latencyThresholdMs: 700, failureThreshold: 5, recoveryThreshold: 3 });
    expect(monitor).toMatchObject({ intervalSeconds: 60, timeoutMs: 8000, latencyThresholdMs: 700, failureThreshold: 5, recoveryThreshold: 3 });
  });

  it.each([
    { name: '' }, { url: 'http://127.0.0.1/health' }, { timeoutMs: 999 }, { timeoutMs: 10001 },
    { intervalSeconds: 20 }, { latencyThresholdMs: 5000 }, { failureThreshold: 6 }, { recoveryThreshold: 0 },
    { userId: new mongoose.Types.ObjectId().toString() }, { status: 'UP' }, { consecutiveFailures: 4 },
    { nextCheckAt: new Date().toISOString() }, { method: 'POST' }, { isPaused: true }, { unexpected: true },
  ])('rejects invalid or server-controlled creation fields', async changes => {
    const response = await first.post('/api/monitors').send({ ...payload, ...changes });
    expect(response.status).toBe(400);
    expect(await Monitor.countDocuments()).toBe(0);
  });

  it('requires authentication on all routes', async () => {
    const id = new mongoose.Types.ObjectId().toString();
    const anonymous = request(app);
    const responses = await Promise.all([
      anonymous.post('/api/monitors').send(payload), anonymous.get('/api/monitors'),
      anonymous.get(`/api/monitors/${id}`), anonymous.patch(`/api/monitors/${id}`).send({ name: 'x' }),
      anonymous.post(`/api/monitors/${id}/pause`), anonymous.post(`/api/monitors/${id}/resume`),
      anonymous.delete(`/api/monitors/${id}`),
    ]);
    expect(responses.every(response => response.status === 401)).toBe(true);
  });

  it('returns empty pagination for an account with no monitors', async () => {
    const response = await first.get('/api/monitors');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ monitors: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } });
  });

  it('lists, paginates, searches literals and filters with deterministic ID ordering', async () => {
    const createdAt = new Date('2026-01-01T00:00:00Z');
    const records = await Monitor.insertMany([
      { ...payload, userId: firstUserId, name: 'API [prod]', status: 'UP', createdAt },
      { ...payload, userId: firstUserId, name: 'API staged', status: 'DOWN', isPaused: true, createdAt },
      { ...payload, userId: firstUserId, name: 'Other', url: 'https://example.com/unique', createdAt },
      { ...payload, userId: secondUserId, name: 'API [prod]', status: 'UP', createdAt },
    ]);
    const response = await first.get('/api/monitors').query({ page: 2, limit: 1, sort: 'oldest' });
    expect(response.body.pagination).toEqual({ page: 2, limit: 1, total: 3, totalPages: 3 });
    expect(response.body.monitors[0]._id).toBe(records[1].id);
    const literal = await first.get('/api/monitors').query({ search: '[prod]' });
    expect(literal.body.monitors.map(monitor => monitor._id)).toEqual([records[0].id]);
    const noRegex = await first.get('/api/monitors').query({ search: '.*' });
    expect(noRegex.body.monitors).toEqual([]);
    const url = await first.get('/api/monitors').query({ search: 'unique' });
    expect(url.body.monitors[0]._id).toBe(records[2].id);
    const filtered = await first.get('/api/monitors').query({ status: 'DOWN', isPaused: 'true' });
    expect(filtered.body.monitors.map(monitor => monitor._id)).toEqual([records[1].id]);
    const active = await first.get('/api/monitors').query({ isPaused: 'false' });
    expect(active.body.monitors).toHaveLength(2);
  });

  it.each([{ page: 0 }, { limit: 101 }, { status: 'PAUSED' }, { isPaused: 'yes' }, { sort: 'random' }, { search: 'x'.repeat(121) }, { unknown: 'x' }])('rejects invalid list query parameters', async query => {
    expect((await first.get('/api/monitors').query(query)).status).toBe(400);
  });

  it('returns monitor details and rejects invalid or nonexistent IDs', async () => {
    const monitor = await create();
    expect((await first.get(`/api/monitors/${monitor._id}`)).body.monitor._id).toBe(monitor._id);
    expect((await first.get('/api/monitors/not-an-id')).status).toBe(400);
    expect((await first.get(`/api/monitors/${new mongoose.Types.ObjectId()}`)).status).toBe(404);
  });

  it('updates configuration, preserves state on rename and reschedules interval changes', async () => {
    const monitor = await create();
    await Monitor.updateOne({ _id: monitor._id }, { status: 'UP', consecutiveSuccesses: 2, lastResponseTimeMs: 30 });
    const renamed = await first.patch(`/api/monitors/${monitor._id}`).send({ name: 'Renamed' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.monitor).toMatchObject({ name: 'Renamed', status: 'UP', consecutiveSuccesses: 2, lastResponseTimeMs: 30, nextCheckAt: monitor.nextCheckAt });
    const updated = await first.patch(`/api/monitors/${monitor._id}`).send({ intervalSeconds: 60, timeoutMs: 2000, latencyThresholdMs: 1000 });
    expect(updated.status).toBe(200);
    expect(updated.body.monitor.intervalSeconds).toBe(60);
    expect(new Date(updated.body.monitor.nextCheckAt).getTime()).toBeGreaterThan(Date.now() + 55000);
  });

  it.each([{}, { status: 'UP' }, { userId: '123' }, { nextCheckAt: '2026-01-01' }, { latencyThresholdMs: 6000 }, { url: 'http://169.254.169.254/' }])('rejects invalid or server-controlled partial updates', async changes => {
    const monitor = await create();
    expect((await first.patch(`/api/monitors/${monitor._id}`).send(changes)).status).toBe(400);
  });

  it('validates timeout against the existing latency threshold', async () => {
    const monitor = await create(first, { latencyThresholdMs: 3000 });
    expect((await first.patch(`/api/monitors/${monitor._id}`).send({ timeoutMs: 2000 })).status).toBe(400);
  });

  it('resets state when URL changes before any history exists', async () => {
    const monitor = await create();
    await Monitor.updateOne({ _id: monitor._id }, { status: 'DOWN', consecutiveFailures: 4, lastCheckedAt: new Date(), lastResponseTimeMs: 12, lastStatusCode: 500, firstFailureAt: new Date() });
    const response = await first.patch(`/api/monitors/${monitor._id}`).send({ url: 'https://example.com/new' });
    expect(response.status).toBe(200);
    expect(response.body.monitor).toMatchObject({ url: 'https://example.com/new', status: 'UNKNOWN', consecutiveFailures: 0,
      consecutiveSuccesses: 0, lastCheckedAt: null, lastResponseTimeMs: null, lastStatusCode: null, firstFailureAt: null });
  });

  it.each(['check', 'incident'])('blocks changes to URL with %s history', async type => {
    const monitor = await create();
    await history(monitor._id, type);
    const response = await first.patch(`/api/monitors/${monitor._id}`).send({ url: 'https://example.com/new' });
    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/create a new monitor/i);
    expect((await Monitor.findById(monitor._id)).url).toBe(payload.url);
    expect((await first.patch(`/api/monitors/${monitor._id}`).send({ name: 'Renamed' })).status).toBe(200);
  });

  it('pauses and resumes idempotently without changing availability or resolving incidents', async () => {
    const monitor = await create();
    await Monitor.updateOne({ _id: monitor._id }, { status: 'DOWN', consecutiveFailures: 3, nextCheckAt: new Date(Date.now() + 60000) });
    const incident = await history(monitor._id, 'incident');
    const pause = await first.post(`/api/monitors/${monitor._id}/pause`);
    expect(pause.status).toBe(200);
    expect(pause.body.monitor).toMatchObject({ isPaused: true, status: 'DOWN', consecutiveFailures: 3 });
    const again = await first.post(`/api/monitors/${monitor._id}/pause`);
    expect(again.body.monitor.updatedAt).toBe(pause.body.monitor.updatedAt);
    const resume = await first.post(`/api/monitors/${monitor._id}/resume`);
    expect(resume.body.monitor).toMatchObject({ isPaused: false, status: 'DOWN', consecutiveFailures: 3 });
    expect(Math.abs(Date.now() - new Date(resume.body.monitor.nextCheckAt).getTime())).toBeLessThan(5000);
    const active = await first.post(`/api/monitors/${monitor._id}/resume`);
    expect(active.body.monitor.nextCheckAt).toBe(resume.body.monitor.nextCheckAt);
    expect(active.body.monitor.updatedAt).toBe(resume.body.monitor.updatedAt);
    expect((await Incident.findById(incident.id)).status).toBe('OPEN');
  });

  it('deletes a monitor and related records while preserving unrelated history', async () => {
    const monitor = await create();
    const other = await create(second);
    await history(monitor._id, 'check'); await history(monitor._id, 'incident');
    await history(other._id, 'check'); await history(other._id, 'incident');
    expect((await first.delete(`/api/monitors/${monitor._id}`)).status).toBe(204);
    expect(await Monitor.findById(monitor._id)).toBeNull();
    expect(await HealthCheck.countDocuments({ monitorId: monitor._id })).toBe(0);
    expect(await Incident.countDocuments({ monitorId: monitor._id })).toBe(0);
    expect(await HealthCheck.countDocuments({ monitorId: other._id })).toBe(1);
    expect(await Incident.countDocuments({ monitorId: other._id })).toBe(1);
    expect((await first.delete(`/api/monitors/${monitor._id}`)).status).toBe(404);
  });

  it('preserves the parent after partial cleanup failure and completes on retry', async () => {
    const monitor = await create();
    await history(monitor._id, 'check'); await history(monitor._id, 'incident');
    const failure = vi.spyOn(Incident, 'deleteMany').mockRejectedValueOnce(new Error('Simulated database failure'));
    try {
      expect((await first.delete(`/api/monitors/${monitor._id}`)).status).toBe(500);
      expect(await Monitor.findById(monitor._id)).not.toBeNull();
      expect((await first.delete(`/api/monitors/${monitor._id}`)).status).toBe(204);
      expect(await Incident.countDocuments({ monitorId: monitor._id })).toBe(0);
    } finally { failure.mockRestore(); }
  });

  it('enforces the per-user monitor count limit', async () => {
    await Monitor.insertMany(Array.from({ length: env.MAX_MONITORS_PER_USER }, (_, index) => ({ ...payload, userId: firstUserId, name: `Monitor ${index}` })));
    expect((await first.post('/api/monitors').send(payload)).status).toBe(409);
    expect((await second.post('/api/monitors').send(payload)).status).toBe(201);
  });
});

describe('Cross-user ownership', () => {
  it('isolates listing, details, modification, pause, resume and deletion in both directions', async () => {
    const a = await create(first);
    const b = await create(second);
    expect((await first.get('/api/monitors')).body.monitors.map(monitor => monitor._id)).toEqual([a._id]);
    expect((await second.get('/api/monitors')).body.monitors.map(monitor => monitor._id)).toEqual([b._id]);
    for (const [agent, target] of [[first, b], [second, a]]) {
      const url = `/api/monitors/${target._id}`;
      for (const response of [
        await agent.get(url), await agent.patch(url).send({ name: 'Hijacked' }),
        await agent.post(url + '/pause'), await agent.post(url + '/resume'), await agent.delete(url),
      ]) expect(response.status).toBe(404);
    }
    expect(await Monitor.countDocuments()).toBe(2);
    expect((await Monitor.findById(a._id)).name).toBe(payload.name);
    expect((await Monitor.findById(b._id)).isPaused).toBe(false);
  });

  it('preserves origin protection on monitor mutations', async () => {
    const monitor = await create();
    expect((await first.post(`/api/monitors/${monitor._id}/pause`).set('Origin', 'https://untrusted.example')).status).toBe(403);
  });
});
