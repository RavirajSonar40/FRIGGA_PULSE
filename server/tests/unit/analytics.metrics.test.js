import { describe, expect, it } from 'vitest';
import { timeRange, fillBuckets, uptime, classification } from '../../src/modules/analytics/analytics.metrics.js';

const now = new Date('2030-01-02T12:03:00Z');

describe('Time range and availability metric utilities', () => {
  it.each([['1h',3600000,13],['24h',86400000,25],['7d',604800000,29],['30d',2592000000,31]])('bounds %s buckets and covers exact half-open range', (range, ms, count) => {
    const selected=timeRange(range,now,30);
    const buckets=fillBuckets(selected,[],()=>({samples:0}));
    expect(selected.end-selected.start).toBe(ms);expect(buckets).toHaveLength(count);
    expect(buckets[0].bucketStart).toEqual(selected.start);expect(buckets.at(-1).bucketEnd).toEqual(now);
    expect(buckets[0].partial).toBe(true);expect(buckets.at(-1).partial).toBe(true);
    expect(buckets.every((bucket,index)=>index===0||buckets[index-1].bucketEnd.getTime()===bucket.bucketStart.getTime())).toBe(true);
  });
  it('clamps retention and rejects unsupported ranges',()=>{
    const selected=timeRange('30d',now,7);
    expect(selected.retentionLimited).toBe(true);expect(selected.end-selected.start).toBe(7*86400000);
    expect(()=>timeRange('2h',now)).toThrow();
  });
  it('returns null without eligible observations and classifies uncertain history',()=>{
    expect(uptime(0,0)).toBeNull();expect(uptime(2,3)).toBeCloseTo(66.66667);
    expect(classification({eligibleChecks:0})).toBe('NO_DATA');
    expect(classification({eligibleChecks:1,failedChecks:1})).toBe('FAILED');
    expect(classification({eligibleChecks:1,slowChecks:1})).toBe('DEGRADED');
    expect(classification({eligibleChecks:1,unclassifiedSuccessfulChecks:1})).toBe('UNKNOWN');
    expect(classification({eligibleChecks:1,healthyChecks:1})).toBe('HEALTHY');
  });
});
