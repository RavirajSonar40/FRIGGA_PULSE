import { useRef, useState } from 'react';
import { Activity } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { useAnalytics } from '../hooks/useAnalytics.js';
import { MetricCard, RangeSelector, formatMetric } from '../components/charts/MetricCard.jsx';
import StatusBadge from '../components/monitors/StatusBadge.jsx';

export default function Dashboard() {
  const { user, logout } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const [range, setRange] = useState('24h');
  const { data, loading, error: analyticsError } = useAnalytics(null, range);
  const metrics = data?.metrics;

  async function signOut() {
    if (pending.current) return;
    pending.current = true;
    setSubmitting(true);
    setError('');
    try { await logout(); }
    catch { setError('Unable to log out. Please try again.'); }
    finally { pending.current = false; setSubmitting(false); }
  }

  return (
    <main className="min-h-screen bg-muted px-6 py-10">
      <div className="mx-auto max-w-5xl">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xl font-semibold"><Activity className="size-7 text-emerald-600" /> Pulse</div>
          <button onClick={signOut} disabled={submitting} className="rounded-md border bg-card px-4 py-2 text-sm font-medium disabled:opacity-60">{submitting ? 'Logging out…' : 'Log out'}</button>
        </header>
        <section className="mt-10 rounded-xl border bg-card p-8 shadow-sm">
          <h1 className="text-3xl font-bold tracking-tight">Welcome, {user.name}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{user.email}</p>
          <div className="mt-6 flex flex-wrap gap-3 border-t pt-5">
            <Link to="/monitors" className="inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Manage monitors</Link>
            <Link to="/incidents" className="inline-block rounded-md border px-4 py-2 text-sm font-medium">View incidents</Link>
          </div>
          {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
        </section>
        <section className="mt-5 rounded-xl border bg-card p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">Monitoring overview</h2><RangeSelector value={range} onChange={setRange} /></div>
          {loading && <p role="status" className="mt-4 text-sm text-muted-foreground">Loading analytics…</p>}
          {analyticsError && <p role="alert" className="mt-4 text-sm text-destructive">{analyticsError}</p>}
          {metrics && <>
            <h3 className="mt-5 text-sm font-medium">Current monitor states</h3>
            <p className="mt-1 text-xs text-muted-foreground">Availability counts include active monitors only.</p>
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                ['Total monitors',metrics.totalMonitors], ['Active',metrics.activeMonitors], ['Paused',metrics.pausedMonitors],
                ['UP',metrics.upMonitors], ['DEGRADED',metrics.degradedMonitors], ['DOWN',metrics.downMonitors], ['UNKNOWN',metrics.unknownMonitors],
                ['Open incidents',metrics.currentOpenIncidents],
              ].map(([label,value]) => <MetricCard key={label} label={label} value={value} />)}
            </div>
            <h3 className="mt-6 text-sm font-medium">Selected range · Check-based metrics</h3>
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
              <MetricCard label="Check-based uptime" value={metrics.uptimePercentage} suffix="%" detail={`${metrics.eligibleChecks} eligible checks`} />
              <MetricCard label="Average latency" value={metrics.averageResponseTimeMs} suffix=" ms" />
              <MetricCard label="Approx. P95" value={metrics.p95ResponseTimeMs} suffix=" ms" />
              <MetricCard label="Failed checks" value={metrics.failedChecks} />
            </div>
            <h3 className="mt-6 text-lg font-semibold">Recent monitors</h3>
            {metrics.monitorSummaries.length ? <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm">
              <thead className="bg-muted text-muted-foreground"><tr>{['Monitor','Status','Latest observation','Latest response','Last checked','Check-based uptime','Incident'].map(label => <th key={label} className="px-3 py-3 font-medium" scope="col">{label}</th>)}</tr></thead>
              <tbody className="divide-y">{metrics.monitorSummaries.map(monitor => <tr key={monitor._id}>
                <td className="px-3 py-3"><Link className="font-medium underline-offset-4 hover:underline" to={`/monitors/${monitor._id}`}>{monitor.name}</Link><p className="text-xs text-muted-foreground">{monitor.endpoint}</p></td>
                <td className="px-3 py-3"><StatusBadge status={monitor.status} isPaused={monitor.isPaused} /></td>
                <td className="px-3 py-3">{monitor.lastCheckSuccess == null ? 'No data' : monitor.lastCheckSuccess ? monitor.lastCheckSlow ? 'Slow success' : 'Successful' : monitor.lastErrorType === 'SSRF_BLOCKED' ? 'Security blocked' : 'Failed'}</td>
                <td className="px-3 py-3">{formatMetric(monitor.lastResponseTimeMs,' ms')}</td>
                <td className="whitespace-nowrap px-3 py-3">{monitor.lastCheckedAt ? new Date(monitor.lastCheckedAt).toLocaleString() : 'Never'}</td>
                <td className="px-3 py-3">{formatMetric(monitor.uptimePercentage,'%')}</td>
                <td className="px-3 py-3">{monitor.currentOpenIncident ? 'Open' : '—'}</td>
              </tr>)}</tbody>
            </table></div> : <p className="mt-3 text-sm text-muted-foreground">No monitors found.</p>}
          </>}
        </section>
      </div>
    </main>
  );
}
