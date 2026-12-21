import http from 'node:http';
import { EventEmitter } from 'node:events';
import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkHttp } from '../../src/monitoring/httpChecker.js';
import { DEMO_SERVICE_URL } from '../../src/security/urlValidator.js';

let mode = 'healthy';
let requests = 0;
let closed = false;
let server;
const demo = { nodeEnv: 'development', allowDemoService: true };
const monitor = { url: DEMO_SERVICE_URL, timeoutMs: 1000, latencyThresholdMs: 100 };

beforeAll(async () => {
  server = http.createServer((req, res) => {
    requests++;
    if (mode === 'reset') return req.socket.destroy();
    if (mode === 'stream') {
      res.writeHead(200);
      res.write('x'.repeat(1024));
      const interval = setInterval(() => res.write('x'.repeat(1024)), 10);
      res.once('close', () => { clearInterval(interval); closed = true; });
      return;
    }
    if (mode === 'slow' || mode === 'timeout') {
      const timer = setTimeout(() => { res.writeHead(200); res.end(); }, mode === 'slow' ? 180 : 2000);
      res.once('close', () => { clearTimeout(timer); closed = true; });
      return;
    }
    if (mode === 302) res.setHeader('Location', 'http://169.254.169.254/secret');
    res.writeHead(mode === 'healthy' ? 200 : mode);
    res.end('body that must not be retained');
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(4000, '127.0.0.1', resolve); });
});

beforeEach(() => { mode = 'healthy'; requests = 0; closed = false; });

afterAll(async () => {
  if (server?.listening) await new Promise(resolve => server.close(resolve));
});

describe('Real HTTP checker against a controlled local server', () => {
  it.each([200, 201, 204])('classifies HTTP %d as successful without storing the body', async status => {
    mode = status;
    const check = await checkHttp(monitor, demo);
    expect(check).toMatchObject({ success: true, statusCode: status, errorType: null, errorMessage: null });
    expect(check.responseTimeMs).toBeGreaterThanOrEqual(0);
    expect(check.checkedAt).toBeInstanceOf(Date);
    expect(check).not.toHaveProperty('body');
  });

  it('classifies slow 2xx as success', async () => {
    mode = 'slow';
    const result = await checkHttp(monitor, demo);
    expect(result).toMatchObject({ success: true, isSlow: true, statusCode: 200 });
    expect(result.responseTimeMs).toBeGreaterThan(100);
  });

  it('rejects redirects without following the private destination', async () => {
    mode = 302;
    const result = await checkHttp(monitor, demo);
    expect(result).toMatchObject({ success: false, isSlow: false, statusCode: 302, errorType: 'HTTP_REDIRECT' });
    expect(requests).toBe(1);
  });

  it.each([404, 503])('classifies HTTP %d as a failed observation', async status => {
    mode = status;
    expect(await checkHttp(monitor, demo)).toMatchObject({ success: false, statusCode: status, errorType: 'HTTP_ERROR' });
  });

  it('times out and closes the active request', async () => {
    mode = 'timeout';
    const result = await checkHttp({ ...monitor, timeoutMs: 60 }, demo);
    expect(result).toMatchObject({ success: false, statusCode: null, errorType: 'TIMEOUT' });
    await vi.waitFor(() => expect(closed).toBe(true));
  });

  it('cancels externally without fabricating a target observation', async () => {
    mode = 'timeout';
    const controller = new AbortController();
    const promise = checkHttp(monitor, { ...demo, signal: controller.signal });
    await vi.waitFor(() => expect(requests).toBe(1));
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(closed).toBe(true));
  });

  it('normalizes connection reset', async () => {
    mode = 'reset';
    expect(await checkHttp(monitor, demo)).toMatchObject({ success: false, statusCode: null, errorType: 'CONNECTION_RESET' });
  });

  it('closes an unbounded response stream immediately after headers', async () => {
    mode = 'stream';
    expect(await checkHttp(monitor, demo)).toMatchObject({ success: true, statusCode: 200 });
    await vi.waitFor(() => expect(closed).toBe(true));
  });

  it('rejects demo endpoint in production and when not enabled', async () => {
    for (const options of [{ nodeEnv: 'production', allowDemoService: true }, { nodeEnv: 'development', allowDemoService: false }]) {
      expect(await checkHttp(monitor, options)).toMatchObject({ success: false, errorType: 'SSRF_BLOCKED' });
    }
    expect(requests).toBe(0);
  });

  it('normalizes connection refused after the local server stops', async () => {
    await new Promise(resolve => server.close(resolve));
    expect(await checkHttp(monitor, demo)).toMatchObject({ success: false, errorType: 'CONNECTION_REFUSED' });
  });
});

function mockRequest({ status = 200, errorCode } = {}) {
  return vi.fn((options, callback) => {
    const req = new EventEmitter();
    req.end = () => queueMicrotask(() => {
      if (errorCode) req.emit('error', Object.assign(new Error('sensitive raw error'), { code: errorCode }));
      else {
        const response = new EventEmitter();
        response.statusCode = status;
        response.destroy = vi.fn();
        callback(response);
      }
    });
    return req;
  });
}

describe('Execution-time SSRF and connection configuration', () => {
  const target = { ...monitor, url: 'https://example.com:8443/path?q=hidden' };
  const publicDns = [{ address: '93.184.216.34', family: 4 }];

  it.each(['http://127.0.0.1/', 'http://10.0.0.1/', 'http://[::1]/', 'http://[::ffff:10.0.0.1]/', 'http://169.254.169.254/'])('blocks unsafe address %s before opening a socket', async url => {
    const request = mockRequest();
    expect(await checkHttp({ ...monitor, url }, { request, nodeEnv: 'production' })).toMatchObject({ success: false, errorType: 'SSRF_BLOCKED' });
    expect(request).not.toHaveBeenCalled();
  });

  it('rejects mixed public/private DNS answers', async () => {
    const request = mockRequest();
    const lookup = vi.fn().mockResolvedValue([...publicDns, { address: 'fc00::1', family: 6 }]);
    expect(await checkHttp(target, { request, lookup })).toMatchObject({ errorType: 'SSRF_BLOCKED' });
    expect(request).not.toHaveBeenCalled();
  });

  it('pins the numeric address, prevents second DNS lookup and keeps original HTTP and TLS identity', async () => {
    const request = mockRequest();
    const lookup = vi.fn().mockResolvedValueOnce(publicDns).mockResolvedValue([{ address: '127.0.0.1', family: 4 }]);
    expect(await checkHttp(target, { request, lookup })).toMatchObject({ success: true });
    expect(lookup).toHaveBeenCalledExactlyOnceWith('example.com', { all: true });
    const options = request.mock.calls[0][0];
    expect(options).toMatchObject({ hostname: '93.184.216.34', family: 4, port: '8443', path: '/path?q=hidden',
      method: 'GET', agent: false, servername: 'example.com', rejectUnauthorized: true, autoSelectFamily: false,
      headers: { Host: 'example.com:8443', 'User-Agent': 'Pulse-Monitor/1.0', Connection: 'close' } });
    expect(options.lookup).toBeUndefined();
    expect(options.headers.Authorization).toBeUndefined();
    expect(options.headers.Cookie).toBeUndefined();
    expect(options.checkServerIdentity('93.184.216.34', { subjectaltname: 'DNS:example.com' })).toBeUndefined();
    expect(options.checkServerIdentity('93.184.216.34', { subjectaltname: 'DNS:another.example.com' })).toBeInstanceOf(Error);
  });

  it('pins a public IPv6 DNS result', async () => {
    const request = mockRequest();
    const lookup = vi.fn().mockResolvedValue([{ address: '2606:4700:4700::1111', family: 6 }]);
    expect(await checkHttp(target, { request, lookup })).toMatchObject({ success: true });
    expect(request.mock.calls[0][0]).toMatchObject({ hostname: '2606:4700:4700::1111', family: 6 });
  });

  it('normalizes DNS error without persisting raw details', async () => {
    const lookup = vi.fn().mockRejectedValue(new Error('secret resolver message'));
    const request = mockRequest();
    expect(await checkHttp(target, { lookup, request })).toMatchObject({ errorType: 'DNS_ERROR', errorMessage: 'DNS lookup failed' });
    expect(request).not.toHaveBeenCalled();
  });

  it('enforces DNS deadline and ignores late DNS answers', async () => {
    let finishLookup;
    const lookup = vi.fn(() => new Promise(resolve => { finishLookup = resolve; }));
    const request = mockRequest();
    expect(await checkHttp({ ...target, timeoutMs: 40 }, { request, lookup })).toMatchObject({ errorType: 'TIMEOUT' });
    finishLookup(publicDns);
    await Promise.resolve();
    expect(request).not.toHaveBeenCalled();
  });

  it('normalizes certificate verification failure', async () => {
    const request = mockRequest({ errorCode: 'ERR_TLS_CERT_ALTNAME_INVALID' });
    const lookup = vi.fn().mockResolvedValue(publicDns);
    expect(await checkHttp(target, { request, lookup })).toMatchObject({ errorType: 'TLS_ERROR', success: false, errorMessage: 'TLS handshake failed' });
  });

  it('does not retry failed HTTP checks', async () => {
    const request = mockRequest({ errorCode: 'ECONNREFUSED' });
    const lookup = vi.fn().mockResolvedValue(publicDns);
    expect(await checkHttp(target, { request, lookup })).toMatchObject({ errorType: 'CONNECTION_REFUSED' });
    expect(request).toHaveBeenCalledTimes(1);
  });
});
