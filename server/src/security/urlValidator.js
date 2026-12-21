import dns from 'node:dns/promises';
import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';
import { env } from '../config/env.js';

export const MAX_URL_LENGTH = 2048;
export const DEMO_SERVICE_URL = 'http://127.0.0.1:4000/health';

const globalIPv6 = ipaddr.parseCIDR('2000::/3');
const localSuffixes = ['localhost', 'localhost6', 'local', 'internal', 'lan', 'home', 'home.arpa', 'test', 'invalid', 'onion', 'localdomain', 'localnet', 'corp', 'svc', 'intranet'];
const cloudPlatformAddresses = new Set(['168.63.129.16']);

function invalid(message, code = 'SSRF_BLOCKED') {
  return Object.assign(new Error(message), { status: 400, code });
}

function isPublicAddress(value) {
  try {
    const address = ipaddr.process(value);
    return address.range() === 'unicast' &&
      (address.kind() === 'ipv4' ? !cloudPlatformAddresses.has(address.toString()) : address.match(globalIPv6));
  } catch {
    return false;
  }
}

export async function resolveMonitorUrl(value, {
  lookup = dns.lookup,
  nodeEnv = env.NODE_ENV,
  allowDemoService = env.ALLOW_DEMO_SERVICE,
  timeoutMs = 3000,
  signal,
} = {}) {
  signal?.throwIfAborted();
  if (typeof value !== 'string' || value.length > MAX_URL_LENGTH || value.includes('#')) {
    throw invalid('URL must be at most 2048 characters and must not contain a fragment');
  }

  let url;
  try { url = new URL(value); }
  catch { throw invalid('Enter a valid HTTP or HTTPS URL'); }

  if (!['http:', 'https:'].includes(url.protocol) || !/^https?:\/\//i.test(value) ||
      url.username || url.password || /^https?:\/\/[^/?#]*@/i.test(value) ||
      url.href.length > MAX_URL_LENGTH || !url.hostname) {
    throw invalid('Enter a valid HTTP or HTTPS URL without embedded credentials');
  }

  if (nodeEnv === 'development' && allowDemoService && url.href === DEMO_SERVICE_URL) {
    return { url, hostname: '127.0.0.1', address: '127.0.0.1', family: 4 };
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (ipaddr.isValid(hostname)) {
    if (!isPublicAddress(hostname)) throw invalid('URL must resolve to a public IP address');
    return { url, hostname, address: hostname, family: isIP(hostname) };
  }

  const labels = hostname.split('.');
  if (hostname.length > 253 || labels.length < 2 ||
      labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
      localSuffixes.some(suffix => hostname === suffix || hostname.endsWith('.' + suffix))) {
    throw invalid('URL must use a valid public hostname');
  }

  let addresses;
  let timeout;
  let abort;
  try {
    const cancellation = new Promise((_, reject) => {
      abort = () => reject(signal.reason);
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) abort();
    });
    addresses = await Promise.race([
      lookup(hostname, { all: true }),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('DNS timeout')), timeoutMs); }),
      cancellation,
    ]);
  } catch {
    signal?.throwIfAborted();
    throw invalid('Unable to resolve the URL hostname', 'DNS_ERROR');
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }

  signal?.throwIfAborted();
  if (!Array.isArray(addresses) || !addresses.length || addresses.some(({ address }) => !isIP(address) || !isPublicAddress(address))) {
    throw invalid('URL must resolve only to public IP addresses');
  }
  return { url, hostname, address: addresses[0].address, family: isIP(addresses[0].address) };
}

export async function validateMonitorUrl(value, options) {
  return (await resolveMonitorUrl(value, options)).url.href;
}
