import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { isIP } from 'node:net';
import { performance } from 'node:perf_hooks';
import { resolveMonitorUrl } from '../security/urlValidator.js';

const messages = {
  HTTP_ERROR: 'Unexpected HTTP status',
  HTTP_REDIRECT: 'Redirect responses are not followed',
  TIMEOUT: 'Request timed out',
  DNS_ERROR: 'DNS lookup failed',
  CONNECTION_REFUSED: 'Connection refused',
  CONNECTION_RESET: 'Connection reset',
  TLS_ERROR: 'TLS handshake failed',
  SSRF_BLOCKED: 'Destination blocked by security policy',
  NETWORK_ERROR: 'Network request failed',
};

function networkError(code = '') {
  if (code === 'ECONNREFUSED') return 'CONNECTION_REFUSED';
  if (code === 'ECONNRESET' || code === 'EPIPE') return 'CONNECTION_RESET';
  if (code === 'ETIMEDOUT') return 'TIMEOUT';
  if (code === 'EPROTO' || /^(ERR_TLS|ERR_SSL|CERT_|DEPTH_ZERO_|SELF_SIGNED_|UNABLE_TO_|HOSTNAME_MISMATCH|INVALID_CA)/.test(code)) return 'TLS_ERROR';
  return 'NETWORK_ERROR';
}

function requestHeaders(destination, signal, request = destination.url.protocol === 'https:' ? https.request : http.request) {
  const { url, address, family, hostname } = destination;
  const secure = url.protocol === 'https:';
  const options = {
    protocol: url.protocol,
    hostname: address,
    family,
    port: url.port || (secure ? 443 : 80),
    path: url.pathname + url.search,
    method: 'GET',
    headers: { Host: url.host, 'User-Agent': 'Pulse-Monitor/1.0', Connection: 'close' },
    agent: false,
    autoSelectFamily: false,
    maxHeaderSize: 16384,
    signal,
    ...(secure && {
      rejectUnauthorized: true,
      servername: isIP(hostname) ? '' : hostname,
      checkServerIdentity: (_host, cert) => tls.checkServerIdentity(hostname, cert),
    }),
  };

  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const req = request(options, response => {
      const statusCode = response.statusCode;
      response.on('error', () => {});
      resolve({ statusCode, observedAt: performance.now(), checkedAt: new Date() });
      response.destroy();
    });
    req.on('error', error => resolve({ errorType: networkError(error.code) }));
    req.on('upgrade', (response, socket) => {
      socket.destroy();
      resolve({ statusCode: response.statusCode, observedAt: performance.now(), checkedAt: new Date() });
    });
    req.end();
  });
}

export async function checkHttp(monitor, { signal, lookup, nodeEnv, allowDemoService, request } = {}) {
  const start = performance.now();
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), monitor.timeoutMs);
  const combined = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal;
  let result;
  try {
    combined.throwIfAborted();
    const destination = await resolveMonitorUrl(monitor.url, {
      lookup, nodeEnv, allowDemoService, timeoutMs: monitor.timeoutMs, signal: combined,
    });
    result = await requestHeaders(destination, combined, request);
    combined.throwIfAborted();
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    if (deadline.signal.aborted) result = { errorType: 'TIMEOUT' };
    else if (error.code === 'SSRF_BLOCKED' || error.code === 'DNS_ERROR') result = { errorType: error.code };
    else throw error;
  } finally {
    clearTimeout(timer);
  }

  const responseTimeMs = Math.max(0, Math.round(((result.observedAt ?? performance.now()) - start) * 100) / 100);
  const statusCode = result.statusCode ?? null;
  const success = statusCode !== null && statusCode >= 200 && statusCode < 300;
  const errorType = success ? null : result.errorType ??
    (statusCode >= 300 && statusCode < 400 ? 'HTTP_REDIRECT' : 'HTTP_ERROR');

  return {
    success,
    statusCode,
    responseTimeMs,
    isSlow: success && responseTimeMs > monitor.latencyThresholdMs,
    errorType,
    errorMessage: errorType ? messages[errorType] : null,
    checkedAt: result.checkedAt ?? new Date(),
  };
}
