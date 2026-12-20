import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { env } from '../../src/config/env.js';
import { createApp } from '../../src/app.js';
import { initializeIndexes } from '../../src/config/database.js';
import { User } from '../../src/modules/auth/user.model.js';
import { Monitor } from '../../src/modules/monitors/monitor.model.js';
import { HealthCheck } from '../../src/modules/health-checks/healthCheck.model.js';
import { Incident } from '../../src/modules/incidents/incident.model.js';
import { SESSION_COOKIE } from '../../src/security/session.js';

const databaseName = `pulse_test_${randomUUID().replaceAll('-', '')}`;
const origin = env.CLIENT_ORIGIN[0];
const credentials = { name: 'Pulse Tester', email: 'tester@example.test', password: 'a-strong-password' };
const app = createApp();
const agent = request.agent(app);
let userId;

beforeAll(async () => {
  await mongoose.connect(env.MONGODB_URI, { dbName: databaseName, serverSelectionTimeoutMS: 5000 });
  if (mongoose.connection.name !== databaseName) throw new Error('Unexpected integration database');
  await initializeIndexes();
}, 20000);

afterAll(async () => {
  try {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === databaseName) {
      await mongoose.connection.dropDatabase();
    }
  } finally {
    await mongoose.disconnect();
  }
}, 20000);

function signToken(subject, options = {}) {
  return jwt.sign({}, env.JWT_SECRET, {
    subject, algorithm: 'HS256', expiresIn: 60, issuer: 'pulse', audience: 'pulse-client', ...options,
  });
}

describe('Authentication', () => {
  it('registers a user, normalizes email and establishes a cookie session', async () => {
    const response = await agent.post('/api/auth/register').set('Origin', origin)
      .send({ ...credentials, email: ' TESTER@Example.Test ', name: ' Pulse Tester ' });
    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({ name: credentials.name, email: credentials.email });
    expect(response.body.user).not.toHaveProperty('passwordHash');
    expect(response.body).not.toHaveProperty('token');
    expect(response.headers['access-control-allow-origin']).toBe(origin);
    expect(response.headers['access-control-allow-credentials']).toBe('true');
    const cookie = response.headers['set-cookie'][0];
    expect(cookie).toMatch(/^pulse_session=/);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/api');
    expect(cookie).toContain(`Max-Age=${env.JWT_EXPIRY_SECONDS}`);
    expect(cookie.includes('; Secure')).toBe(env.NODE_ENV === 'production');
    userId = response.body.user.id;
  });

  it('hashes passwords and excludes passwordHash from normal queries and JSON', async () => {
    const user = await User.findById(userId).select('+passwordHash');
    expect(user.passwordHash).not.toBe(credentials.password);
    expect(await bcrypt.compare(credentials.password, user.passwordHash)).toBe(true);
    expect(user.toJSON()).not.toHaveProperty('passwordHash');
    expect((await User.findById(userId)).passwordHash).toBeUndefined();
  });

  it.each([
    { name: 'x', email: 'invalid', password: 'short' },
    { name: 'Valid Name', email: 'valid@example.test', password: 'é'.repeat(37) },
  ])('rejects invalid registration data', async data => {
    const response = await request(app).post('/api/auth/register').send(data);
    expect(response.status).toBe(400);
    expect(response.body.fields).toHaveProperty('password');
  });

  it('rejects duplicate normalized email and enforces the database constraint', async () => {
    const response = await request(app).post('/api/auth/register').send({ ...credentials, email: credentials.email.toUpperCase() });
    expect(response.status).toBe(409);
    await expect(User.create({ name: 'Duplicate', email: credentials.email, passwordHash: 'test-hash' })).rejects.toMatchObject({ code: 11000 });
  });

  it('handles concurrent duplicate registration', async () => {
    const payload = { ...credentials, email: 'race@example.test' };
    const responses = await Promise.all([1, 2].map(() => request(app).post('/api/auth/register').send(payload)));
    expect(responses.map(response => response.status).sort()).toEqual([201, 409]);
  });

  it('logs in and returns sanitized user information', async () => {
    const response = await request(app).post('/api/auth/login').send(credentials);
    expect(response.status).toBe(200);
    expect(response.body.user.id).toBe(userId);
    expect(response.body.user).not.toHaveProperty('passwordHash');
    expect(response.headers['set-cookie'][0]).toContain('HttpOnly');
  });

  it.each([
    { email: credentials.email, password: 'wrong-password' },
    { email: 'unknown@example.test', password: 'wrong-password' },
  ])('returns the same generic 401 for invalid credentials', async data => {
    const response = await request(app).post('/api/auth/login').send(data);
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: 'Invalid email or password' });
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('requires credentials for the current user', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
  });

  it('rejects an invalid JWT signature', async () => {
    const response = await request(app).get('/api/auth/me').set('Cookie', `${SESSION_COOKIE}=invalid.jwt.token`);
    expect(response.status).toBe(401);
  });

  it('rejects a JWT signed with another key', async () => {
    const token = jwt.sign({}, 'different-integration-test-signing-key', {
      algorithm: 'HS256', subject: userId, issuer: 'pulse', audience: 'pulse-client', expiresIn: 60,
    });
    const response = await request(app).get('/api/auth/me').set('Cookie', `${SESSION_COOKIE}=${token}`);
    expect(response.status).toBe(401);
  });

  it('rejects an expired JWT', async () => {
    const response = await request(app).get('/api/auth/me').set('Cookie', `${SESSION_COOKIE}=${signToken(userId, { expiresIn: -1 })}`);
    expect(response.status).toBe(401);
  });

  it('rejects an unexpected JWT algorithm', async () => {
    const response = await request(app).get('/api/auth/me').set('Cookie', `${SESSION_COOKIE}=${signToken(userId, { algorithm: 'HS384' })}`);
    expect(response.status).toBe(401);
  });

  it('rejects a token whose user no longer exists', async () => {
    const deletedId = new mongoose.Types.ObjectId().toString();
    const response = await request(app).get('/api/auth/me').set('Cookie', `${SESSION_COOKIE}=${signToken(deletedId)}`);
    expect(response.status).toBe(401);
  });

  it('restores authenticated user information from the cookie', async () => {
    const response = await agent.get('/api/auth/me');
    expect(response.status).toBe(200);
    expect(response.body.user.id).toBe(userId);
    expect(response.body.user).not.toHaveProperty('passwordHash');
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it.each(['/register', '/login', '/logout'])('rejects untrusted origin for %s', async path => {
    const response = await request(app).post(`/api/auth${path}`).set('Origin', 'https://untrusted.example').send(credentials);
    expect(response.status).toBe(403);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('requires JSON and does not echo malformed body contents', async () => {
    const form = await request(app).post('/api/auth/login').type('form').send(credentials);
    expect(form.status).toBe(415);
    const malformed = await request(app).post('/api/auth/login').type('json').send('{"password":"confidential"');
    expect(malformed.status).toBe(400);
    expect(malformed.body).toEqual({ error: 'Invalid JSON request' });
  });

  it('clears matching cookie attributes at logout, including expired sessions', async () => {
    const response = await agent.post('/api/auth/logout').set('Origin', origin).send({});
    expect(response.status).toBe(200);
    const cookie = response.headers['set-cookie'][0];
    expect(cookie).toContain('pulse_session=;');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/api');
    expect(cookie).toContain('Expires=Thu, 01 Jan 1970');
    expect((await agent.get('/api/auth/me')).status).toBe(401);
    const expired = await request(app).post('/api/auth/logout')
      .set('Cookie', `${SESSION_COOKIE}=${signToken(userId, { expiresIn: -1 })}`).send({});
    expect(expired.status).toBe(200);
  });

  it('rate limits repeated credential attempts', async () => {
    let response;
    for (let attempt = 0; attempt < 21; attempt += 1) {
      response = await request(app).post('/api/auth/login').send({});
      if (response.status === 429) break;
      expect(response.status).toBe(400);
    }
    expect(response.status).toBe(429);
    expect(response.body.error).toMatch(/too many/i);
    expect(response.headers['retry-after']).toBeDefined();
  });
});

describe('Database indexes and retention', () => {
  it('initializes all explicit collection indexes', async () => {
    const userIndexes = await User.collection.indexes();
    expect(userIndexes).toContainEqual(expect.objectContaining({ key: { email: 1 }, unique: true }));
    const monitorIndexes = await Monitor.collection.indexes();
    expect(monitorIndexes).toContainEqual(expect.objectContaining({ key: { userId: 1, createdAt: -1 } }));
    expect(monitorIndexes).toContainEqual(expect.objectContaining({ key: { isPaused: 1, nextCheckAt: 1 } }));
    const incidentIndexes = await Incident.collection.indexes();
    expect(incidentIndexes).toContainEqual(expect.objectContaining({ key: { monitorId: 1, startedAt: -1 } }));
    expect(incidentIndexes).toContainEqual(expect.objectContaining({ key: { monitorId: 1 }, unique: true, partialFilterExpression: { status: 'OPEN' } }));
    const checkIndexes = await HealthCheck.collection.indexes();
    expect(checkIndexes).toContainEqual(expect.objectContaining({ key: { monitorId: 1, checkedAt: -1 } }));
    expect(checkIndexes).toContainEqual(expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }));
  });

  it('prevents two open incidents while allowing resolved history', async () => {
    const monitorId = new mongoose.Types.ObjectId();
    const data = { monitorId, reason: 'Failed checks', startedAt: new Date(), detectedAt: new Date() };
    const incident = await Incident.create(data);
    await expect(Incident.create(data)).rejects.toMatchObject({ code: 11000 });
    await Incident.create({ ...data, status: 'RESOLVED' });
    incident.status = 'RESOLVED';
    await incident.save();
    expect((await Incident.create(data)).status).toBe('OPEN');
  });

  it('computes retention and sanitizes arbitrary upstream error text', async () => {
    const checkedAt = new Date();
    const check = await HealthCheck.create({
      monitorId: new mongoose.Types.ObjectId(), checkedAt, success: false, responseTimeMs: 10,
      errorType: 'NETWORK_ERROR', errorMessage: 'Authorization: Bearer confidential',
      responseBody: 'secret', authorization: 'secret',
    });
    expect(check.expiresAt.getTime() - checkedAt.getTime()).toBe(env.HEALTH_CHECK_RETENTION_DAYS * 86400000);
    expect(check.errorMessage).toBe('Health check failed');
    expect(check.toObject()).not.toHaveProperty('responseBody');
    expect(check.toObject()).not.toHaveProperty('authorization');
  });
});
