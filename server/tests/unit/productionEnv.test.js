import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../../', import.meta.url));
const base = {
  ...process.env,
  NODE_ENV: 'production',
  CLIENT_ORIGIN: 'https://pulse.example.com',
  JWT_SECRET: randomBytes(32).toString('hex'),
  ALLOW_DEMO_SERVICE: 'false',
};
function validate(changes) {
  return spawnSync(process.execPath, ['--input-type=module', '-e', "import('./src/config/env.js')"], {
    cwd: root, env: { ...base, ...changes }, encoding: 'utf8',
  });
}

describe('production environment boundaries', () => {
  it('accepts HTTPS origin and a generated secret', () => {
    expect(validate({}).status).toBe(0);
  });
  it('rejects HTTP origins, demo exceptions and placeholder JWT secrets', () => {
    for (const changes of [
      { CLIENT_ORIGIN: 'http://pulse.example.com' },
      { ALLOW_DEMO_SERVICE: 'true' },
      { JWT_SECRET: 'changeme'.repeat(6) },
    ]) {
      expect(validate(changes).status).not.toBe(0);
    }
  });
});
