import { describe, expect, it } from 'vitest';
import { evaluateState } from '../../src/monitoring/stateEvaluator.js';

const time = new Date('2026-01-01T00:00:00.000Z');
const base = { status: 'UNKNOWN', consecutiveFailures: 0, consecutiveSuccesses: 0, firstFailureAt: null,
  firstRecoveryAt: null, failureThreshold: 3, recoveryThreshold: 2, latencyThresholdMs: 500, timeoutMs: 5000, intervalSeconds: 30 };
const success = { success: true, responseTimeMs: 500, checkedAt: time };
const failure = { success: false, errorType: 'HTTP_ERROR', checkedAt: time };

describe('Deterministic availability evaluation', () => {
  it.each(['UNKNOWN','UP','DEGRADED'])('classifies healthy and slow success from %s', status => {
    expect(evaluateState({ ...base,status,consecutiveFailures:2 },success).state).toMatchObject({status:'UP',consecutiveFailures:0,firstFailureAt:null});
    expect(evaluateState({...base,status},{...success,responseTimeMs:501}).state.status).toBe('DEGRADED');
  });
  it('keeps status for unconfirmed failures and opens at the threshold', () => {
    const a=evaluateState({...base,status:'UP'},failure);
    expect(a).toMatchObject({state:{status:'UP',consecutiveFailures:1,firstFailureAt:time},transition:null});
    const b=evaluateState({...base,...a.state}, {...failure,checkedAt:new Date(+time+1000)});
    const c=evaluateState({...base,...b.state},{...failure,checkedAt:new Date(+time+2000)});
    expect(c).toMatchObject({state:{status:'DOWN',consecutiveFailures:3},transition:{type:'open',startedAt:time,detectedAt:new Date(+time+2000)}});
    expect(evaluateState({...base,...c.state},failure).state.consecutiveFailures).toBe(3);
  });
  it('counts a timeout toward the threshold and opens an incident with reason TIMEOUT', () => {
    const monitor = { ...base, status: 'UP', failureThreshold: 2 };
    const first = evaluateState(monitor, failure);
    const checkedAt = new Date(+time + 1000);
    const second = evaluateState({ ...monitor, ...first.state, lastCheckedAt: time }, {
      success: false, errorType: 'TIMEOUT', checkedAt,
    });

    expect(second).toMatchObject({
      state: { status: 'DOWN', consecutiveFailures: 2 },
      transition: { type: 'open', reason: 'TIMEOUT', startedAt: time, detectedAt: checkedAt },
    });
  });
  it('requires consecutive recovery and accepts a slow successful final check', () => {
    const a=evaluateState({...base,status:'DOWN'},success);
    expect(a).toMatchObject({state:{status:'DOWN',consecutiveSuccesses:1,firstRecoveryAt:time},transition:null});
    const b=evaluateState({...base,...a.state},{...success,responseTimeMs:700,checkedAt:new Date(+time+2000)});
    expect(b).toMatchObject({state:{status:'DEGRADED',consecutiveSuccesses:0,firstRecoveryAt:null},transition:{type:'resolve',recoveredAt:time,resolvedAt:new Date(+time+2000)}});
    const interruption=evaluateState({...base,...a.state},failure);
    expect(interruption.state).toMatchObject({status:'DOWN',consecutiveSuccesses:0,firstRecoveryAt:null});
  });
  it('clears incomplete sequences for security and unclassified non-availability observations', () => {
    for(const errorType of ['SSRF_BLOCKED','INTERNAL_ERROR',null]) {
      const result=evaluateState({...base,status:'DOWN',consecutiveSuccesses:1,firstRecoveryAt:time},{...failure,errorType});
      expect(result).toMatchObject({state:{status:'DOWN',consecutiveSuccesses:0,consecutiveFailures:0,firstRecoveryAt:null},transition:null});
    }
  });
  it('resets incomplete tracking across an excessive gap without changing confirmed state', () => {
    const later=new Date(+time+66000);
    const result=evaluateState({...base,status:'DOWN',lastCheckedAt:time,consecutiveSuccesses:1,firstRecoveryAt:time},{...success,checkedAt:later});
    expect(result).toMatchObject({state:{status:'DOWN',consecutiveSuccesses:1,firstRecoveryAt:later},transition:null});
  });
});
