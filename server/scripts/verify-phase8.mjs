// Disposable local end-to-end verification. Never points at the configured application database.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';

if (process.env.NODE_ENV === 'production') throw new Error('Development verification only');
const root = fileURLToPath(new URL('../../', import.meta.url));
const databaseName = `pulse_test_phase8_${randomUUID().replaceAll('-', '')}`;
const uri = new URL(process.env.MONGODB_URI);
uri.pathname = `/${databaseName}`;
const port = 5188;
const base = `http://127.0.0.1:${port}/api`;
const demoBase = 'http://127.0.0.1:4000';
let apiProcess;
let demoProcess;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function assert(condition, message) { if (!condition) throw new Error(message); }
async function waitFor(predicate, label, timeoutMs = 35000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const result = await predicate().catch(() => null);
    if (result) return result;
    await sleep(500);
  }
  throw new Error(`Timed out: ${label}`);
}
async function request(path, { method = 'GET', cookie, body, expected = 200 } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { ...(cookie && { Cookie: cookie }), ...(body && { 'Content-Type': 'application/json' }), Origin: 'http://localhost:5173' },
    body: body && JSON.stringify(body),
  });
  const data = response.status === 204 ? null : await response.json();
  assert(response.status === expected, `${method} ${path}: expected ${expected}, received ${response.status}`);
  return { data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
async function mode(name, delayMs) {
  const response = await fetch(`${demoBase}/mode/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(delayMs ? { delayMs } : {}) });
  assert(response.ok, `Demo mode ${name} failed`);
}
function startApi() {
  apiProcess = spawn(process.execPath, ['server/src/server.js'], {
    cwd: root, stdio: 'ignore',
    env: { ...process.env, MONGODB_URI: uri.toString(), PORT: String(port), NODE_ENV: 'development', ALLOW_DEMO_SERVICE: 'true', MONITORING_ENABLED: 'true' },
  });
  return waitFor(async () => (await fetch(`${base}/health`)).ok, 'API startup', 15000);
}
async function stopApi() {
  if (!apiProcess || apiProcess.exitCode !== null) return;
  const child = apiProcess;
  const done = new Promise(resolve => child.once('exit', resolve));
  child.kill();
  await Promise.race([done, sleep(5000)]);
  apiProcess = null;
}

try {
  demoProcess = spawn(process.execPath, ['demo-service/server.js'], { cwd: root, stdio: 'ignore', env: { ...process.env, NODE_ENV: 'development' } });
  await waitFor(async () => (await fetch(`${demoBase}/mode`)).ok, 'demo service startup', 10000);
  await mode('healthy');
  await startApi();
  const token = randomUUID().slice(0, 8);
  const credentialsA = { name: 'Phase Eight A', email: `phase8-a-${token}@example.test`, password: 'local-test-password-123' };
  const credentialsB = { name: 'Phase Eight B', email: `phase8-b-${token}@example.test`, password: 'local-test-password-123' };
  const a = await request('/auth/register', { method: 'POST', body: credentialsA, expected: 201 });
  const b = await request('/auth/register', { method: 'POST', body: credentialsB, expected: 201 });
  const cookieA = a.cookie;
  const cookieB = b.cookie;
  assert(cookieA && cookieB, 'Registration cookies missing');
  await request('/auth/me', { cookie: cookieA });
  await request('/auth/login', { method: 'POST', body: { email: credentialsA.email, password: credentialsA.password } });
  const configuration = { name: 'Restart Demo API', url: `${demoBase}/health`, intervalSeconds: 15, timeoutMs: 5000, latencyThresholdMs: 500, failureThreshold: 2, recoveryThreshold: 2 };
  const created = await request('/monitors', { method: 'POST', cookie: cookieA, body: configuration, expected: 201 });
  const id = created.data.monitor._id;
  assert(created.data.monitor.status === 'UNKNOWN', 'Initial status not UNKNOWN');
  const foreign = await request('/monitors', { method: 'POST', cookie: cookieB, body: { ...configuration, name: 'Other Owner API' }, expected: 201 });
  const foreignId = foreign.data.monitor._id;

  await waitFor(async () => (await request(`/monitors/${id}`, { cookie: cookieA })).data.monitor.status === 'UP', 'scheduled UP');
  const firstHistory = await request(`/monitors/${id}/checks`, { cookie: cookieA });
  assert(firstHistory.data.checks.some(check => check.success && check.statusCode === 200), 'Scheduled healthy check absent');
  await mode('slow', 1200);
  const slow = await request(`/monitors/${id}/check`, { method: 'POST', cookie: cookieA, expected: 201 });
  assert(slow.data.check.success && slow.data.check.isSlow, 'Slow successful check absent');
  assert((await request(`/monitors/${id}`, { cookie: cookieA })).data.monitor.status === 'DEGRADED', 'Slow check did not degrade');
  await mode('down');
  const firstFail = await request(`/monitors/${id}/check`, { method: 'POST', cookie: cookieA, expected: 201 });
  assert(firstFail.data.check.statusCode === 503, 'First failed HTTP response absent');
  assert((await request(`/monitors/${id}/incidents`, { cookie: cookieA })).data.incidents.length === 0, 'Premature incident');
  await request(`/monitors/${id}/check`, { method: 'POST', cookie: cookieA, expected: 201 });
  const opened = await request(`/monitors/${id}/incidents?status=OPEN`, { cookie: cookieA });
  assert(opened.data.incidents.length === 1, 'Exactly one incident should open');
  const incidentId = opened.data.incidents[0]._id;
  await request(`/monitors/${id}/check`, { method: 'POST', cookie: cookieA, expected: 201 });
  assert((await request(`/monitors/${id}/incidents`, { cookie: cookieA })).data.incidents.length === 1, 'Duplicate incident after repeated failure');

  const beforeRestart = await request(`/monitors/${id}/checks?limit=100`, { cookie: cookieA });
  const beforeAnalytics = await request(`/monitors/${id}/analytics`, { cookie: cookieA });
  await stopApi();
  await startApi();
  assert((await request(`/monitors/${id}`, { cookie: cookieA })).data.monitor.status === 'DOWN', 'DOWN status lost after restart');
  assert((await request(`/monitors/${id}/checks?limit=100`, { cookie: cookieA })).data.checks.length === beforeRestart.data.checks.length, 'History lost after restart');
  assert((await request(`/monitors/${id}/analytics`, { cookie: cookieA })).data.totalChecks === beforeAnalytics.data.totalChecks, 'Analytics changed on restart');
  assert((await request(`/monitors/${id}/incidents?status=OPEN`, { cookie: cookieA })).data.incidents.length === 1, 'Open incident lost on restart');
  await waitFor(async () => (await request(`/monitors/${id}/checks?limit=100`, { cookie: cookieA })).data.checks.length > beforeRestart.data.checks.length, 'scheduler resume after restart', 25000);
  assert((await request(`/monitors/${id}/incidents`, { cookie: cookieA })).data.incidents.length === 1, 'Duplicate after restart');
  await mode('healthy');
  await request(`/monitors/${id}/check`, { method: 'POST', cookie: cookieA, expected: 201 });
  const recovery = await request(`/monitors/${id}`, { cookie: cookieA });
  assert(recovery.data.monitor.status === 'DOWN' && recovery.data.monitor.consecutiveSuccesses === 1, 'Recovery confirmed too early');
  await request(`/monitors/${id}/check`, { method: 'POST', cookie: cookieA, expected: 201 });
  const resolved = await request(`/incidents/${incidentId}`, { cookie: cookieA });
  assert(resolved.data.incident.status === 'RESOLVED' && resolved.data.incident.downtimeSeconds >= 0, 'Incident did not resolve');
  const analytics = await request(`/monitors/${id}/analytics`, { cookie: cookieA });
  assert(analytics.data.failedChecks >= 3 && analytics.data.slowChecks >= 1 && analytics.data.incidentsResolvedInRange === 1, 'Analytics do not match observations');

  const inaccessible = [
    ['GET', `/monitors/${id}`], ['PATCH', `/monitors/${id}`, { name: 'Hijack' }],
    ['POST', `/monitors/${id}/pause`], ['POST', `/monitors/${id}/resume`], ['POST', `/monitors/${id}/check`],
    ['DELETE', `/monitors/${id}`], ['GET', `/monitors/${id}/checks`], ['GET', `/monitors/${id}/incidents`],
    ['GET', `/incidents/${incidentId}`], ['GET', `/monitors/${id}/analytics`],
    ['GET', `/monitors/${id}/analytics/latency`], ['GET', `/monitors/${id}/analytics/uptime`],
  ];
  for (const [method, path, body] of inaccessible) await request(path, { method, cookie: cookieB, body, expected: 404 });
  await request(`/monitors/${id}`, { method: 'PATCH', cookie: cookieB, body: { userId: b.data.user.id }, expected: 400 });
  const overviewB = await request('/analytics/overview', { cookie: cookieB });
  assert(overviewB.data.totalMonitors === 1 && overviewB.data.monitorSummaries.every(row => String(row._id) === foreignId), 'Foreign dashboard leaked data');
  assert((await request(`/incidents?monitorId=${id}`, { cookie: cookieB })).data.incidents.length === 0, 'Foreign incident filter leaked data');

  await request(`/monitors/${id}/pause`, { method: 'POST', cookie: cookieA });
  const pausedCount = (await request(`/monitors/${id}/checks?limit=100`, { cookie: cookieA })).data.pagination.total;
  await sleep(16500);
  assert((await request(`/monitors/${id}/checks?limit=100`, { cookie: cookieA })).data.pagination.total === pausedCount, 'Checks ran while paused');
  await request(`/monitors/${id}/resume`, { method: 'POST', cookie: cookieA });
  await waitFor(async () => (await request(`/monitors/${id}/checks?limit=100`, { cookie: cookieA })).data.pagination.total > pausedCount, 'scheduler resume after pause');
  await request(`/monitors/${id}`, { method: 'PATCH', cookie: cookieA, body: { name: 'Restart Demo API Edited' } });
  assert((await request('/monitors?search=Edited', { cookie: cookieA })).data.monitors.some(monitor => monitor._id === id), 'Search/edit failed');
  await request(`/monitors/${id}`, { method: 'DELETE', cookie: cookieA, expected: 204 });
  await sleep(16500);
  await mongoose.connect(uri.toString(), { serverSelectionTimeoutMS: 5000 });
  assert(mongoose.connection.name === databaseName, 'Unexpected database connection');
  for (const collection of ['monitors', 'health_checks', 'incidents']) {
    const count = await mongoose.connection.db.collection(collection).countDocuments({ ...(collection === 'monitors' ? { _id: new mongoose.Types.ObjectId(id) } : { monitorId: new mongoose.Types.ObjectId(id) }) });
    assert(count === 0, `Orphaned ${collection} records`);
  }
  await request('/auth/logout', { method: 'POST', cookie: cookieA });
  await request('/analytics/overview', { expected: 401 });
  console.log(JSON.stringify({ result: 'pass', database: databaseName, checksBeforeRestart: beforeRestart.data.checks.length, totalChecks: analytics.data.totalChecks, failedChecks: analytics.data.failedChecks, slowChecks: analytics.data.slowChecks, incidentStatus: resolved.data.incident.status, observedDowntimeSeconds: resolved.data.incident.downtimeSeconds, crossUserChecks: inaccessible.length }));
} finally {
  await stopApi();
  demoProcess?.kill();
  if (mongoose.connection.readyState !== 1) await mongoose.connect(uri.toString(), { serverSelectionTimeoutMS: 5000 });
  if (mongoose.connection.name !== databaseName) throw new Error('Refusing to remove unexpected database');
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  console.log('Disposed isolated Phase 8 database');
}
