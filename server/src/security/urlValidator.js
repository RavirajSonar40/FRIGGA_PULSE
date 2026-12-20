import dns from 'node:dns/promises';
import ipaddr from 'ipaddr.js';
import { env } from '../config/env.js';

export const MAX_URL_LENGTH = 2048;
export const DEMO_SERVICE_URL = 'http://127.0.0.1:4000/health';

const globalIPv6 = ipaddr.parseCIDR('2000::/3');
const localSuffixes = ['localhost', 'localhost6', 'local', 'internal', 'lan', 'home', 'home.arpa', 'test', 'invalid', 'onion', 'localdomain', 'localnet', 'corp', 'svc', 'intranet'];
const cloudPlatformAddresses = new Set(['168.63.129.16']);

function invalid(message) {
  return Object.assign(new Error(message), { status: 400 });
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

export async function validateMonitorUrl(value, {
  lookup = dns.lookup,
  nodeEnv = env.NODE_ENV,
  allowDemoService = env.ALLOW_DEMO_SERVICE,
} = {}) {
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

  if (nodeEnv === 'development' && allowDemoService && url.href === DEMO_SERVICE_URL) return url.href;

  const hostname = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (ipaddr.isValid(hostname)) {
    if (!isPublicAddress(hostname)) throw invalid('URL must resolve to a public IP address');
    return url.href;
  }

  const labels = hostname.split('.');
  if (hostname.length > 253 || labels.length < 2 ||
      labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
      localSuffixes.some(suffix => hostname === suffix || hostname.endsWith('.' + suffix))) {
    throw invalid('URL must use a valid public hostname');
  }

  let addresses;
  let timeout;
  try {
    addresses = await Promise.race([
      lookup(hostname, { all: true }),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('DNS timeout')), 3000); }),
    ]);
  } catch {
    throw invalid('Unable to resolve the URL hostname');
  } finally {
    clearTimeout(timeout);
  }

  if (!Array.isArray(addresses) || !addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw invalid('URL must resolve only to public IP addresses');
  }
  return url.href;
}
