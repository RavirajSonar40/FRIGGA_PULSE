import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Activity } from 'lucide-react';
import MonitorForm from '../components/monitors/MonitorForm.jsx';
import StatusBadge from '../components/monitors/StatusBadge.jsx';
import { monitorService } from '../services/monitor.service.js';
import { incidentService } from '../services/incident.service.js';
import IncidentTable from '../components/incidents/IncidentTable.jsx';
import MonitorStats from '../components/monitors/MonitorStats.jsx';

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
    <main className="min-h-screen bg-muted px-6 py-10">
      <div className="mx-auto max-w-3xl">
        <header className="flex items-center justify-between"><Link to="/dashboard" className="flex items-center gap-2 text-xl font-semibold"><Activity className="size-7 text-emerald-600" /> Pulse</Link><Link to="/monitors" className="text-sm font-medium underline-offset-4 hover:underline">All monitors</Link></header>
        {loading && <p role="status" className="mt-8 text-sm text-muted-foreground">Loading monitor…</p>}
        {error && <p role="alert" className="mt-5 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {refreshError && <p role="alert" className="mt-5 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">{refreshError}</p>}
        {!loading && monitor && <section className="mt-8 rounded-xl border bg-card p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0"><h1 className="break-words text-3xl font-bold tracking-tight">{monitor.name}</h1><p className="mt-2 break-all text-sm text-muted-foreground">{monitor.url}</p></div>
            <div><p className="mb-1 text-xs text-muted-foreground">Confirmed availability</p><StatusBadge status={monitor.status} isPaused={monitor.isPaused} /></div>
          </div>
          {!editing && <dl className="mt-7 grid grid-cols-2 gap-5 border-t pt-5 sm:grid-cols-3">
            {[
              ['Method', monitor.method], ['Interval', `${monitor.intervalSeconds}s`], ['Timeout', `${monitor.timeoutMs} ms`],
              ['Latency threshold', `${monitor.latencyThresholdMs} ms`], ['Failure threshold', monitor.failureThreshold],
              ['Recovery threshold', monitor.recoveryThreshold],
            ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-sm font-medium">{value}</dd></div>)}
          </dl>}
          {editing ? <div className="mt-7 border-t pt-5"><h2 className="mb-4 text-lg font-semibold">Edit configuration</h2><MonitorForm monitor={monitor} onSubmit={update} onCancel={() => setEditing(false)} /></div> :
            <div className="mt-7 flex flex-wrap gap-3 border-t pt-5">
              <button disabled={busy || confirming || monitor.isPaused} onClick={() => runAction('check')} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">{busy ? 'Please wait…' : 'Run check'}</button>
              <button disabled={busy || confirming} onClick={() => setEditing(true)} className="rounded-md border px-4 py-2 text-sm font-medium disabled:opacity-60">Edit monitor</button>
              <button disabled={busy || confirming} onClick={() => runAction(monitor.isPaused ? 'resume' : 'pause')} className="rounded-md border px-4 py-2 text-sm font-medium disabled:opacity-60">{monitor.isPaused ? 'Resume monitor' : 'Pause monitor'}</button>
              <button disabled={busy || confirming} onClick={() => setConfirming(true)} className="rounded-md border border-red-200 px-4 py-2 text-sm font-medium text-destructive disabled:opacity-60">Delete monitor</button>
            </div>}
          {confirming && <div role="alert" className="mt-5 rounded-md border border-red-200 bg-red-50 p-4"><p className="text-sm font-medium text-red-800">Delete {monitor.name} and its related records?</p><div className="mt-3 flex gap-2"><button disabled={busy} onClick={() => runAction('delete')} className="rounded-md bg-red-700 px-3 py-2 text-sm font-medium text-white disabled:opacity-60">Confirm deletion</button><button disabled={busy} onClick={() => setConfirming(false)} className="rounded-md border border-red-200 bg-white px-3 py-2 text-sm font-medium">Cancel</button></div></div>}
        </section>}
        {!loading && monitor && <MonitorStats id={id} />}
        {!loading && monitor && <section className="mt-5 rounded-xl border bg-card p-6 shadow-sm sm:p-8">
          <h2 className="text-xl font-semibold">Latest observation</h2>
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              ['Result', observationLabel(monitor.lastCheckSuccess, monitor.lastCheckSlow, monitor.lastErrorType)],
              ['Last checked', monitor.lastCheckedAt ? new Date(monitor.lastCheckedAt).toLocaleString() : 'Never'],
              ['HTTP status', monitor.lastStatusCode ?? '—'],
              ['Response time', monitor.lastResponseTimeMs == null ? '—' : `${monitor.lastResponseTimeMs} ms`],
            ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-sm font-medium">{value}</dd></div>)}
          </dl>
          {monitor.lastErrorType && <p className="mt-3 text-sm text-muted-foreground">{monitor.lastErrorType}</p>}
          <div className="mt-4 grid gap-3 rounded-md border p-4 text-sm sm:grid-cols-2">
            <p>Failure progress: {monitor.consecutiveFailures} / {monitor.failureThreshold}</p>
            <p>Recovery progress: {monitor.consecutiveSuccesses} / {monitor.recoveryThreshold}</p>
            {monitor.isPaused ? <p className="text-muted-foreground">Monitoring paused</p> : monitor.status === 'DOWN' ? <p className="font-medium text-destructive">Confirmed outage</p> : monitor.consecutiveFailures > 0 ? <p className="text-amber-700">Unconfirmed failures</p> : null}
          </div>
          {openIncident && <Link to={`/incidents/${openIncident._id}`} className="mt-4 block rounded-md border border-red-200 p-3 text-sm font-medium text-destructive">View current open incident</Link>}
          <h2 className="mt-7 border-t pt-5 text-xl font-semibold">Recent incidents</h2>
          {incidents === null ? <p className="mt-4 text-sm text-muted-foreground">Incident history unavailable.</p> : <IncidentTable incidents={incidents} />}
          <h2 className="mt-7 border-t pt-5 text-xl font-semibold">Recent health checks</h2>
          {checks === null ? <p className="mt-4 text-sm text-muted-foreground">History unavailable.</p> : checks.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">No health checks recorded yet.</p> :
            <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm">
              <thead className="bg-muted text-muted-foreground"><tr>{['Checked at', 'Observation', 'HTTP status', 'Latency', 'Error'].map(label => <th key={label} scope="col" className="px-3 py-2 font-medium">{label}</th>)}</tr></thead>
              <tbody className="divide-y">{checks.map(check => <tr key={check._id}>
                <td className="whitespace-nowrap px-3 py-3">{new Date(check.checkedAt).toLocaleString()}</td>
                <td className="px-3 py-3">{observationLabel(check.success, check.isSlow, check.errorType)}</td>
                <td className="px-3 py-3">{check.statusCode ?? '—'}</td>
                <td className="whitespace-nowrap px-3 py-3">{check.responseTimeMs} ms</td>
                <td className="px-3 py-3">{check.errorType ?? '—'}</td>
              </tr>)}</tbody>
            </table></div>}
        </section>}
      </div>
    </main>
  );
}
