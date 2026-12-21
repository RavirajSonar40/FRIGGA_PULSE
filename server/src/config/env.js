import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173').transform(value => value.split(',').map(origin => origin.trim())).refine(origins => origins.every(origin => {
    try {
      const url = new URL(origin);
      return ['http:', 'https:'].includes(url.protocol) && url.origin === origin;
    } catch { return false; }
  }), 'Expected comma-separated HTTP(S) origins'),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, 'Expected a MongoDB connection URI'),
  JWT_SECRET: z.string().min(32, 'Use a randomly generated secret of at least 32 characters'),
  JWT_EXPIRY_SECONDS: z.coerce.number().int().positive().max(2592000).default(86400),
  BCRYPT_COST: z.coerce.number().int().min(10).max(15).default(12),
  HEALTH_CHECK_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(30),
  MAX_MONITORS_PER_USER: z.coerce.number().int().min(1).max(20).default(20),
  ALLOW_DEMO_SERVICE: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
  MONITORING_ENABLED: z.enum(['true', 'false']).default('true').transform(value => value === 'true'),
  MONITOR_POLL_INTERVAL_MS: z.coerce.number().int().min(100).max(60000).default(1000),
  MONITOR_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
  MONITOR_SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
});

const result = schema.safeParse(process.env);
if (!result.success) {
  throw new Error('Invalid environment configuration: ' + result.error.issues.map(issue => issue.path.join('.') + ' - ' + issue.message).join('; '));
}

if (result.data.NODE_ENV === 'production') {
  if (result.data.CLIENT_ORIGIN.some(origin => !origin.startsWith('https://'))) {
    throw new Error('Production CLIENT_ORIGIN must use HTTPS');
  }
  if (result.data.JWT_SECRET.toLowerCase().includes('example') || result.data.JWT_SECRET.toLowerCase().includes('changeme')) {
    throw new Error('Production JWT_SECRET must not use a placeholder');
  }
  if (result.data.ALLOW_DEMO_SERVICE) {
    throw new Error('ALLOW_DEMO_SERVICE must be false in production');
  }
}

export const env = result.data;
