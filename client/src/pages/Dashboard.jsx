import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAnalytics } from '../hooks/useAnalytics.js';
import { MetricCard, formatMetric } from '../components/charts/MetricCard.jsx';
import StatusBadge from '../components/monitors/StatusBadge.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import TimeRangeSelector from '../components/ui/TimeRangeSelector.jsx';
import LoadingState from '../components/ui/LoadingState.jsx';
import ErrorState from '../components/ui/ErrorState.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';

export default function Dashboard() {
  const [range, setRange] = useState('24h');
  const { data, loading, error: analyticsError } = useAnalytics(null, range);
  const metrics = data?.metrics;

  return (
    <main>
      <PageHeader eyebrow="Operations" title="Overview" description="Your API health and reliability at a glance."
        actions={<>
          <TimeRangeSelector value={range} onChange={setRange} />
          <Link to="/monitors?create=1" className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
            <Plus className="size-4" aria-hidden="true" /> Add monitor
          </Link>
        </>} />

      <section className="mt-8 rounded-xl border bg-card p-6 shadow-sm" aria-labelledby="monitoring-overview-heading">
        <h2 id="monitoring-overview-heading" className="text-xl font-semibold">Monitoring overview</h2>
        {loading && !metrics && <LoadingState label="Loading analytics…" className="mt-4" />}
        <ErrorState message={analyticsError} className="mt-4" />
        {metrics && (
          <>
            {metrics.totalMonitors === 0 && (
              <EmptyState className="mt-5 rounded-xl border bg-muted"
                title="Start monitoring your first endpoint"
                description="Pulse checks your API on a schedule and detects outages after consecutive failures."
                action={<Link to="/monitors?create=1" className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Add monitor</Link>} />
            )}
            <h3 className="mt-5 text-sm font-medium">Current monitor states</h3>
            <p className="mt-1 text-xs text-muted-foreground">Availability counts include active monitors only.</p>
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                ['Total monitors', metrics.totalMonitors], ['Active', metrics.activeMonitors], ['Paused', metrics.pausedMonitors],
                ['UP', metrics.upMonitors], ['DEGRADED', metrics.degradedMonitors], ['DOWN', metrics.downMonitors], ['UNKNOWN', metrics.unknownMonitors],
              ].map(([label, value]) => <MetricCard key={label} label={label} value={value} />)}
              <MetricCard label="Open incidents" value={metrics.currentOpenIncidents}
                to={metrics.currentOpenIncidents > 0 ? '/incidents?status=OPEN' : undefined} linkLabel={metrics.currentOpenIncidents > 0 ? 'View open incidents' : undefined} />
            </div>
            <h3 className="mt-6 text-sm font-medium">Selected range ({range}) · Check-based metrics</h3>
            <p className="mt-1 text-xs text-muted-foreground">Historical metrics for the selected time range; missing data is shown as unavailable.</p>
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
              <MetricCard label="Check-based uptime" value={metrics.uptimePercentage} suffix="%" detail={`${metrics.eligibleChecks} eligible checks`} />
              <MetricCard label="Average latency" value={metrics.averageResponseTimeMs} suffix=" ms" />
              <MetricCard label="Approx. P95" value={metrics.p95ResponseTimeMs} suffix=" ms" />
              <MetricCard label="Failed checks" value={metrics.failedChecks} />
            </div>
            <h3 className="mt-6 text-lg font-semibold">Recent monitors</h3>
            {metrics.monitorSummaries.length ? (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-muted text-muted-foreground"><tr>
                    {['Monitor', 'Status', 'Latest observation', 'Latest response', 'Last checked', 'Check-based uptime', 'Incident'].map(label => <th key={label} className="px-3 py-3 font-medium" scope="col">{label}</th>)}
                  </tr></thead>
                  <tbody className="divide-y">{metrics.monitorSummaries.map(monitor => <tr key={monitor._id}>
                    <td className="px-3 py-3"><Link className="font-medium underline-offset-4 hover:underline" to={`/monitors/${monitor._id}`}>{monitor.name}</Link><p className="text-xs text-muted-foreground">{monitor.endpoint}</p></td>
                    <td className="px-3 py-3"><StatusBadge status={monitor.status} isPaused={monitor.isPaused} /></td>
                    <td className="px-3 py-3">{monitor.lastCheckSuccess == null ? 'No data' : monitor.lastCheckSuccess ? monitor.lastCheckSlow ? 'Slow success' : 'Successful' : monitor.lastErrorType === 'SSRF_BLOCKED' ? 'Security blocked' : 'Failed'}</td>
                    <td className="px-3 py-3">{formatMetric(monitor.lastResponseTimeMs, ' ms')}</td>
                    <td className="whitespace-nowrap px-3 py-3">{monitor.lastCheckedAt ? new Date(monitor.lastCheckedAt).toLocaleString() : 'Never'}</td>
                    <td className="px-3 py-3">{formatMetric(monitor.uptimePercentage, '%')}</td>
                    <td className="px-3 py-3">{monitor.currentOpenIncident
                      ? <Link className="font-medium text-destructive underline underline-offset-4" to={`/incidents?status=OPEN&monitorId=${monitor._id}`}>Open incident</Link>
                      : '—'}</td>
                  </tr>)}</tbody>
                </table>
              </div>
            ) : <EmptyState className="mt-3" title="No monitors found" description="Add a monitor to start collecting availability and response-time data." />}
          </>
        )}
      </section>
    </main>
  );
}
