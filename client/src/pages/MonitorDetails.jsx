import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import MonitorForm from '../components/monitors/MonitorForm.jsx';
import StatusBadge from '../components/monitors/StatusBadge.jsx';
import { monitorService } from '../services/monitor.service.js';
import { incidentService } from '../services/incident.service.js';
import IncidentTable from '../components/incidents/IncidentTable.jsx';
import MonitorStats from '../components/monitors/MonitorStats.jsx';
import LoadingState from '../components/ui/LoadingState.jsx';
import ErrorState from '../components/ui/ErrorState.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import ConfirmationDialog from '../components/ui/ConfirmationDialog.jsx';

export default function MonitorDetails() {
  const { id } = useParams();
  return <MonitorDetailsContent key={id} id={id} />;
}

function observationLabel(success, slow, errorType) {
  if (success == null) return 'No observation yet';
  if (success) return slow ? 'Successful · slow' : 'Successful';
  return errorType === 'SSRF_BLOCKED' ? 'Security blocked' : 'Failed';
}

function MonitorDetailsContent({ id }) {
  const navigate = useNavigate();
  const [monitor, setMonitor] = useState(null);
  const [checks, setChecks] = useState(null);
  const [incidents, setIncidents] = useState(null);
  const [openIncident, setOpenIncident] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshError, setRefreshError] = useState('');
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [analyticsRevision, setAnalyticsRevision] = useState(0);
  const pending = useRef(false);

  useEffect(() => {
    if (busy || editing) return;
    const controller = new AbortController();
    let timer;
    async function refresh() {
      const [details, history, recentIncidents, currentIncident] = await Promise.allSettled([
        monitorService.details(id, controller.signal),
        monitorService.history(id, { page: 1, limit: 10 }, controller.signal),
        incidentService.forMonitor(id, { page: 1, limit: 5 }, controller.signal),
        incidentService.forMonitor(id, { status: 'OPEN', limit: 1 }, controller.signal),
      ]);
      if (controller.signal.aborted) return;
      if (details.status === 'fulfilled') setMonitor(details.value);
      else if (details.reason.response?.status === 404) setMonitor(null);
      if (history.status === 'fulfilled') setChecks(history.value.checks);
      if (recentIncidents.status === 'fulfilled') setIncidents(recentIncidents.value.incidents);
      if (currentIncident.status === 'fulfilled') setOpenIncident(currentIncident.value.incidents[0] ?? null);
      const failed = [details, history, recentIncidents, currentIncident].find(result => result.status === 'rejected');
      setRefreshError(failed ? failed.reason.response?.data?.error || 'Unable to refresh monitoring data.' : '');
      setLoading(false);
      timer = setTimeout(refresh, 5000);
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id, busy, editing]);

  async function update(changes) {
    setMonitor(await monitorService.update(id, changes));
    setAnalyticsRevision(value => value + 1);
    setEditing(false);
  }

  async function runAction(action) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      if (action === 'delete') {
        await monitorService.remove(id);
        navigate('/monitors', { replace: true });
      } else if (action === 'check') {
        await monitorService.check(id);
        setAnalyticsRevision(value => value + 1);
      } else {
        setMonitor(await monitorService[action](id));
      }
    } catch (error) {
      setError(error.response?.data?.error || 'Unable to complete the action.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <main>
      <Link to="/monitors" className="text-sm font-medium text-primary hover:underline">← All monitors</Link>
      {loading && <LoadingState label="Loading monitor…" className="mt-6" />}
      <ErrorState message={error} className="mt-5" />
      <ErrorState message={refreshError} className="mt-5" />
      {!loading && !monitor && !error && <EmptyState className="mt-6 rounded-xl border bg-card" title="Monitor not found" description="It may have been deleted or is no longer available to this account."
        action={<Link to="/monitors" className="rounded-md border px-4 py-2 text-sm font-medium">Back to monitors</Link>} />}

      {!loading && monitor && (
        <section className="mt-6 rounded-xl border bg-card p-6 shadow-sm sm:p-8" aria-labelledby="monitor-heading">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-widest text-primary">Monitor</p>
              <h1 id="monitor-heading" className="mt-2 break-words text-3xl font-bold tracking-tight">{monitor.name}</h1>
              <p className="mt-2 break-all text-sm text-muted-foreground">{monitor.url}</p>
            </div>
            <div>
              <p className="mb-1 text-xs text-muted-foreground">Confirmed availability</p>
              <StatusBadge status={monitor.status} isPaused={monitor.isPaused} />
            </div>
          </div>
          {monitor.isPaused && <p className="mt-4 rounded-md border bg-muted p-3 text-sm text-muted-foreground">Monitoring is paused. Scheduled checks are stopped until you resume.</p>}
          {!editing && <dl className="mt-7 grid grid-cols-2 gap-5 border-t pt-5 sm:grid-cols-3">
            {[
              ['Method', monitor.method], ['Interval', `${monitor.intervalSeconds}s`], ['Timeout', `${monitor.timeoutMs} ms`],
              ['Latency threshold', `${monitor.latencyThresholdMs} ms`], ['Failure threshold', monitor.failureThreshold],
              ['Recovery threshold', monitor.recoveryThreshold],
            ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-sm font-medium">{value}</dd></div>)}
          </dl>}
          {editing ? <div className="mt-7 border-t pt-5"><h2 className="mb-4 text-lg font-semibold">Edit configuration</h2><MonitorForm monitor={monitor} onSubmit={update} onCancel={() => setEditing(false)} /></div> :
            <div className="mt-7 flex flex-wrap gap-3 border-t pt-5">
              <button type="button" disabled={busy || confirming || monitor.isPaused} onClick={() => runAction('check')} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">{busy ? 'Please wait…' : 'Run check'}</button>
              <button type="button" disabled={busy || confirming} onClick={() => setEditing(true)} className="rounded-md border px-4 py-2 text-sm font-medium disabled:opacity-60">Edit monitor</button>
              <button type="button" disabled={busy || confirming} onClick={() => runAction(monitor.isPaused ? 'resume' : 'pause')} className="rounded-md border px-4 py-2 text-sm font-medium disabled:opacity-60">{monitor.isPaused ? 'Resume monitor' : 'Pause monitor'}</button>
              <button type="button" disabled={busy || confirming} onClick={() => setConfirming(true)} className="rounded-md border border-destructive/40 px-4 py-2 text-sm font-medium text-destructive disabled:opacity-60">Delete monitor</button>
            </div>}
          <ConfirmationDialog open={confirming} busy={busy}
            title={`Delete ${monitor.name}?`}
            description="This permanently deletes the monitor and its related health checks and incidents. This action cannot be undone."
            confirmLabel="Delete monitor" cancelLabel="Cancel"
            onConfirm={() => runAction('delete')} onCancel={() => setConfirming(false)} />
        </section>
      )}

      {!loading && monitor && (
        <section className="mt-5 rounded-xl border bg-card p-6 shadow-sm sm:p-8" aria-labelledby="current-observation-heading">
          <h2 id="current-observation-heading" className="text-xl font-semibold">Current observation</h2>
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              ['Latest result', observationLabel(monitor.lastCheckSuccess, monitor.lastCheckSlow, monitor.lastErrorType)],
              ['Latest response time', monitor.lastResponseTimeMs == null ? '—' : `${monitor.lastResponseTimeMs} ms`],
              ['Latest check', monitor.lastCheckedAt ? new Date(monitor.lastCheckedAt).toLocaleString() : 'Never'],
              ['HTTP status', monitor.lastStatusCode ?? '—'],
            ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm font-medium">{value}</dd></div>)}
          </dl>
          {monitor.lastErrorType && <p className="mt-3 text-sm text-muted-foreground">Error classification: <span className="font-medium text-foreground">{monitor.lastErrorType}</span></p>}
          <div className="mt-4 grid gap-3 rounded-md border p-4 text-sm sm:grid-cols-2">
            <p>Failure confirmation progress: {monitor.consecutiveFailures} / {monitor.failureThreshold}</p>
            <p>Recovery confirmation progress: {monitor.consecutiveSuccesses} / {monitor.recoveryThreshold}</p>
            {monitor.isPaused ? <p className="text-muted-foreground">Monitoring paused</p> : monitor.status === 'DOWN' ? <p className="font-medium text-destructive">Confirmed outage</p> : monitor.consecutiveFailures > 0 ? <p className="font-medium text-amber-300">Unconfirmed failures</p> : null}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Latest observation is the most recent check result. Confirmed availability changes only after configured failure or recovery thresholds are met.</p>
        </section>
      )}

      {!loading && monitor && <MonitorStats id={id} refreshKey={analyticsRevision} />}

      {!loading && monitor && (
        <section className="mt-5 rounded-xl border bg-card p-6 shadow-sm sm:p-8" aria-labelledby="incident-history-heading">
          <h2 id="incident-history-heading" className="text-xl font-semibold">Incident history</h2>
          {openIncident && <Link to={`/incidents/${openIncident._id}`} className="mt-4 block rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm font-medium text-destructive">Open incident in progress · View current incident</Link>}
          {incidents === null ? <p className="mt-4 text-sm text-muted-foreground">Incident history unavailable.</p> : <IncidentTable incidents={incidents} />}
        </section>
      )}

      {!loading && monitor && (
        <section className="mt-5 rounded-xl border bg-card p-6 shadow-sm sm:p-8" aria-labelledby="check-history-heading">
          <h2 id="check-history-heading" className="text-xl font-semibold">Recent health checks</h2>
          {checks === null ? <p className="mt-4 text-sm text-muted-foreground">History unavailable.</p> : checks.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">No health checks recorded yet.</p> :
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted text-muted-foreground"><tr>{['Checked at', 'Observation', 'HTTP status', 'Response time', 'Error classification'].map(label => <th key={label} scope="col" className="px-3 py-2 font-medium">{label}</th>)}</tr></thead>
                <tbody className="divide-y">{checks.map(check => <tr key={check._id}>
                  <td className="whitespace-nowrap px-3 py-3">{new Date(check.checkedAt).toLocaleString()}</td>
                  <td className="px-3 py-3">{observationLabel(check.success, check.isSlow, check.errorType)}</td>
                  <td className="px-3 py-3">{check.statusCode ?? '—'}</td>
                  <td className="whitespace-nowrap px-3 py-3">{check.responseTimeMs == null ? '—' : `${check.responseTimeMs} ms`}</td>
                  <td className="px-3 py-3">{check.errorType ?? '—'}</td>
                </tr>)}</tbody>
              </table>
            </div>}
        </section>
      )}
    </main>
  );
}
