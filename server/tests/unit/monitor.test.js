import { describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { Monitor } from '../../src/modules/monitors/monitor.model.js';

const base = { userId: new mongoose.Types.ObjectId(), name: ' API ', url: 'https://example.com/health' };

describe('Monitor model', () => {
  it('sets the MVP defaults and validates the document', async () => {
    const monitor = new Monitor(base);
    await expect(monitor.validate()).resolves.toBeUndefined();
    expect(monitor.toObject()).toMatchObject({ name: 'API', method: 'GET', intervalSeconds: 30, timeoutMs: 5000,
      latencyThresholdMs: 500, failureThreshold: 3, recoveryThreshold: 2, status: 'UNKNOWN', isPaused: false,
      consecutiveFailures: 0, consecutiveSuccesses: 0, firstFailureAt: null, firstRecoveryAt: null,
      lastCheckedAt: null, lastResponseTimeMs: null, lastStatusCode: null });
    expect(monitor.nextCheckAt).toBeInstanceOf(Date);
  });

  it.each([
    ['userId', null], ['name', ' '], ['url', 'ftp://example.com'], ['url', 'https://user:pass@example.com'],
    ['method', 'POST'], ['intervalSeconds', 20], ['timeoutMs', 999], ['timeoutMs', 10001],
    ['latencyThresholdMs', 0], ['latencyThresholdMs', 5000], ['failureThreshold', 1.5], ['failureThreshold', 6],
    ['recoveryThreshold', 0], ['recoveryThreshold', 4], ['status', 'PAUSED'], ['consecutiveFailures', -1],
    ['consecutiveSuccesses', 0.5],
  ])('rejects invalid %s value %s', async (field, value) => {
    const monitor = new Monitor({ ...base, [field]: value });
    await expect(monitor.validate()).rejects.toMatchObject({ errors: { [field]: expect.anything() } });
  });

  it('allows a paused monitor with an independent availability status', async () => {
    const monitor = new Monitor({ ...base, isPaused: true, status: 'UP' });
    await expect(monitor.validate()).resolves.toBeUndefined();
  });
});
