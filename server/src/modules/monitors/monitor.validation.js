import { z } from 'zod';
import { MAX_URL_LENGTH } from '../../security/urlValidator.js';
import { MONITOR_DEFAULTS } from './monitor.model.js';

const configuration = z.strictObject({
  name: z.string().trim().min(1).max(120),
  url: z.string().trim().min(1).max(MAX_URL_LENGTH),
  intervalSeconds: z.number().int().refine(value => [15, 30, 60, 120, 300].includes(value), 'Invalid interval'),
  timeoutMs: z.number().min(1000).max(10000),
  latencyThresholdMs: z.number().positive(),
  failureThreshold: z.number().int().min(1).max(5),
  recoveryThreshold: z.number().int().min(1).max(3),
});

function validateLatency(config, context) {
  if (config.latencyThresholdMs >= config.timeoutMs) {
    context.addIssue({ code: 'custom', path: ['latencyThresholdMs'], message: 'Latency threshold must be lower than timeout' });
  }
}

export const createMonitorSchema = configuration.extend({
  intervalSeconds: configuration.shape.intervalSeconds.default(MONITOR_DEFAULTS.intervalSeconds),
  timeoutMs: configuration.shape.timeoutMs.default(MONITOR_DEFAULTS.timeoutMs),
  latencyThresholdMs: configuration.shape.latencyThresholdMs.default(MONITOR_DEFAULTS.latencyThresholdMs),
  failureThreshold: configuration.shape.failureThreshold.default(MONITOR_DEFAULTS.failureThreshold),
  recoveryThreshold: configuration.shape.recoveryThreshold.default(MONITOR_DEFAULTS.recoveryThreshold),
}).superRefine(validateLatency);

export const updateMonitorSchema = configuration.partial().refine(value => Object.keys(value).length > 0, 'Supply at least one configuration field');

const integerQuery = z.string().regex(/^\d+$/).transform(Number);
export const checkQuerySchema = z.strictObject({
  page: integerQuery.pipe(z.number().int().min(1).max(1000000)).optional().transform(value => value ?? 1),
  limit: integerQuery.pipe(z.number().int().min(1).max(100)).optional().transform(value => value ?? 10),
});
export const monitorQuerySchema = z.strictObject({
  page: integerQuery.pipe(z.number().int().min(1).max(1000000)).optional().transform(value => value ?? 1),
  limit: integerQuery.pipe(z.number().int().min(1).max(100)).optional().transform(value => value ?? 10),
  search: z.string().trim().max(120).optional(),
  status: z.enum(['UNKNOWN', 'UP', 'DEGRADED', 'DOWN']).optional(),
  isPaused: z.enum(['true', 'false']).transform(value => value === 'true').optional(),
  sort: z.enum(['newest', 'oldest']).default('newest'),
});

export const monitorIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid monitor ID');

export function validateMonitorInput(schema, property) {
  return (req, res, next) => {
    const result = schema.safeParse(property === 'id' ? req.params.id : req[property]);
    if (!result.success) {
      const fields = Object.fromEntries(result.error.issues.map(issue => [issue.path.join('.') || property, issue.message]));
      return res.status(400).json({ error: 'Invalid monitor request', fields });
    }
    req[`validated${property[0].toUpperCase()}${property.slice(1)}`] = result.data;
    next();
  };
}
