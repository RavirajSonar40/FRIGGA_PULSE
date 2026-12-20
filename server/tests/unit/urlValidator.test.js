import { describe, expect, it, vi } from 'vitest';
import { validateMonitorUrl, DEMO_SERVICE_URL } from '../../src/security/urlValidator.js';

const publicAddresses = [{ address: '93.184.216.34', family: 4 }, { address: '2606:4700:4700::1111', family: 6 }];
const options = { lookup: vi.fn().mockResolvedValue(publicAddresses), nodeEnv: 'production', allowDemoService: false };

describe('Configuration-time URL validation', () => {
  it.each(['http://example.com/health', 'https://example.com/health', 'https://8.8.8.8/', 'https://[2606:4700:4700::1111]/'])('accepts public endpoint %s', async url => {
    await expect(validateMonitorUrl(url, options)).resolves.toBe(url);
  });

  it('requests all DNS addresses', async () => {
    await validateMonitorUrl('https://example.com/', options);
    expect(options.lookup).toHaveBeenCalledWith('example.com', { all: true });
  });

  it.each([
    'ftp://example.com/', 'file:///etc/passwd', 'https://user:password@example.com/', 'https://@example.com/',
    'https://example.com/#fragment', 'https://example.com/#', 'http://localhost:4000/', 'http://foo.localhost/',
    'http://printer.local/', 'http://intranet/', 'http://foo.home.arpa/', 'http://0.0.0.0/',
    'http://127.0.0.1/', 'http://2130706433/', 'http://0x7f000001/', 'http://10.0.0.1/',
    'http://172.16.0.1/', 'http://192.168.1.1/', 'http://100.64.0.1/', 'http://169.254.169.254/',
    'http://169.254.170.2/', 'http://168.63.129.16/', 'http://[::ffff:168.63.129.16]/', 'http://224.0.0.1/', 'http://192.0.2.1/', 'http://198.18.1.1/',
    'http://[::]/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[::ffff:192.168.0.1]/',
    'http://[fe80::1]/', 'http://[fc00::1]/', 'http://[ff02::1]/', 'http://[2001:db8::1]/',
    'http://[64:ff9b::a00:1]/', 'http://[2002:0a00:0001::]/',
    'https://example.com/' + 'a'.repeat(2048),
  ])('rejects unsafe URL %s', async url => {
    await expect(validateMonitorUrl(url, options)).rejects.toMatchObject({ status: 400 });
  });

  it.each([
    [{ address: '10.0.0.1', family: 4 }],
    [{ address: '93.184.216.34', family: 4 }, { address: 'fc00::1', family: 6 }],
    [{ address: '::ffff:169.254.169.254', family: 6 }],
    [{ address: '168.63.129.16', family: 4 }],
    [],
  ])('rejects DNS answers not exclusively public', async addresses => {
    await expect(validateMonitorUrl('https://example.com/', { ...options, lookup: vi.fn().mockResolvedValue(addresses) })).rejects.toMatchObject({ status: 400 });
  });

  it('handles DNS failures safely', async () => {
    await expect(validateMonitorUrl('https://example.com/', { ...options, lookup: vi.fn().mockRejectedValue(new Error('internal resolver details')) })).rejects.toMatchObject({ status: 400, message: 'Unable to resolve the URL hostname' });
  });

  it('allows only the explicit demo endpoint when enabled in development', async () => {
    const development = { ...options, nodeEnv: 'development', allowDemoService: true };
    await expect(validateMonitorUrl(DEMO_SERVICE_URL, development)).resolves.toBe(DEMO_SERVICE_URL);
    await expect(validateMonitorUrl('http://127.0.0.1:4000/other', development)).rejects.toMatchObject({ status: 400 });
    await expect(validateMonitorUrl('http://127.0.0.1:4001/health', development)).rejects.toMatchObject({ status: 400 });
    await expect(validateMonitorUrl('http://192.168.1.2:4000/health', development)).rejects.toMatchObject({ status: 400 });
  });

  it.each(['production', 'test'])('disables the demo exception in %s', async nodeEnv => {
    await expect(validateMonitorUrl(DEMO_SERVICE_URL, { ...options, nodeEnv, allowDemoService: true })).rejects.toMatchObject({ status: 400 });
  });

  it('requires explicit enablement in development', async () => {
    await expect(validateMonitorUrl(DEMO_SERVICE_URL, { ...options, nodeEnv: 'development' })).rejects.toMatchObject({ status: 400 });
  });
});
