import { lazy, Suspense, useState } from 'react';
import { useAnalytics } from '../../hooks/useAnalytics.js';
import { MetricCard } from '../charts/MetricCard.jsx';
import UptimeChart from '../charts/UptimeChart.jsx';
import TimeRangeSelector from '../ui/TimeRangeSelector.jsx';
import LoadingState from '../ui/LoadingState.jsx';
import ErrorState from '../ui/ErrorState.jsx';

const LatencyChart = lazy(() => import('../charts/LatencyChart.jsx'));

export default function MonitorStats({ id, refreshKey = 0 }) {
  const [range, setRange] = useState('24h');
  const { data, loading, error } = useAnalytics(id, range, refreshKey);
  const metrics = data?.metrics;
  return <section className="mt-5 rounded-xl border bg-card p-6 shadow-sm sm:p-8" aria-labelledby="monitor-analytics-heading">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="monitor-analytics-heading" className="text-xl font-semibold">Analytics</h2>
      <TimeRangeSelector id="monitor-time-range" value={range} onChange={setRange} />
    </div>
    {loading && !metrics && <LoadingState label="Loading analytics…" className="mt-4" />}
    <ErrorState message={error} className="mt-4" />
    {metrics && <div className="mt-4 space-y-5">
      <p className="text-xs text-muted-foreground">Check-based uptime · {range} · {metrics.eligibleChecks} eligible checks · {metrics.excludedChecks} excluded · P95 approximate{metrics.effectiveRange.retentionLimited ? ' · Range limited by retention' : ''}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <MetricCard label="Check-based uptime" value={metrics.uptimePercentage} suffix="%" />
        <MetricCard label="Total checks" value={metrics.totalChecks} />
        <MetricCard label="Average response time" value={metrics.averageResponseTimeMs} suffix=" ms" detail={`${metrics.successfulLatencySampleCount} successful samples`} />
        <MetricCard label="Approx. P95" value={metrics.p95ResponseTimeMs} suffix=" ms" />
        <MetricCard label="Failed checks" value={metrics.failedChecks} />
        <MetricCard label="Slow successful checks" value={metrics.slowChecks} />
        <MetricCard label="Incidents started" value={metrics.incidentsStartedInRange} />
        <MetricCard label="Incidents resolved" value={metrics.incidentsResolvedInRange} />
        <MetricCard label="Avg. observed duration" value={metrics.averageObservedIncidentDurationSeconds} suffix=" s" />
        <MetricCard label="Avg. detection delay" value={metrics.averageDetectionDelaySeconds} suffix=" s" />
        <MetricCard label="Avg. recovery confirmation" value={metrics.averageRecoveryConfirmationDelaySeconds} suffix=" s" />
      </div>
      <Suspense fallback={<LoadingState label="Loading latency chart…" className="rounded-lg border" />}>
        <LatencyChart buckets={data.latency.buckets} />
      </Suspense>
      <UptimeChart buckets={data.availability.buckets} />
    </div>}
  </section>;
}
