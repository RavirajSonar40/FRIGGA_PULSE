import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Activity } from 'lucide-react';
import MonitorForm from '../components/monitors/MonitorForm.jsx';
import StatusBadge from '../components/monitors/StatusBadge.jsx';
import { monitorService } from '../services/monitor.service.js';

export default function MonitorDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [monitor, setMonitor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setMonitor(null);
    setLoading(true);
    setError('');
    setEditing(false);
    setConfirming(false);
    monitorService.details(id, controller.signal)
      .then(result => { if (!controller.signal.aborted) setMonitor(result); })
      .catch(error => { if (!controller.signal.aborted) setError(error.response?.data?.error || 'Unable to load monitor.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id]);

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
        {!loading && monitor && <section className="mt-8 rounded-xl border bg-card p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0"><h1 className="break-words text-3xl font-bold tracking-tight">{monitor.name}</h1><p className="mt-2 break-all text-sm text-muted-foreground">{monitor.url}</p></div>
            <StatusBadge status={monitor.status} isPaused={monitor.isPaused} />
          </div>
          {!editing && <dl className="mt-7 grid grid-cols-2 gap-5 border-t pt-5 sm:grid-cols-3">
            {[
              ['Method', monitor.method], ['Interval', `${monitor.intervalSeconds}s`], ['Timeout', `${monitor.timeoutMs} ms`],
              ['Latency threshold', `${monitor.latencyThresholdMs} ms`], ['Failure threshold', monitor.failureThreshold],
              ['Recovery threshold', monitor.recoveryThreshold], ['Last checked', monitor.lastCheckedAt ? new Date(monitor.lastCheckedAt).toLocaleString() : 'Never'],
            ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-sm font-medium">{value}</dd></div>)}
          </dl>}
          {editing ? <div className="mt-7 border-t pt-5"><h2 className="mb-4 text-lg font-semibold">Edit configuration</h2><MonitorForm monitor={monitor} onSubmit={update} onCancel={() => setEditing(false)} /></div> :
            <div className="mt-7 flex flex-wrap gap-3 border-t pt-5">
              <button disabled={busy || confirming} onClick={() => setEditing(true)} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">Edit monitor</button>
              <button disabled={busy || confirming} onClick={() => runAction(monitor.isPaused ? 'resume' : 'pause')} className="rounded-md border px-4 py-2 text-sm font-medium disabled:opacity-60">{monitor.isPaused ? 'Resume monitor' : 'Pause monitor'}</button>
              <button disabled={busy || confirming} onClick={() => setConfirming(true)} className="rounded-md border border-red-200 px-4 py-2 text-sm font-medium text-destructive disabled:opacity-60">Delete monitor</button>
            </div>}
          {confirming && <div role="alert" className="mt-5 rounded-md border border-red-200 bg-red-50 p-4"><p className="text-sm font-medium text-red-800">Delete {monitor.name} and its related records?</p><div className="mt-3 flex gap-2"><button disabled={busy} onClick={() => runAction('delete')} className="rounded-md bg-red-700 px-3 py-2 text-sm font-medium text-white disabled:opacity-60">Confirm deletion</button><button disabled={busy} onClick={() => setConfirming(false)} className="rounded-md border border-red-200 bg-white px-3 py-2 text-sm font-medium">Cancel</button></div></div>}
        </section>}
      </div>
    </main>
  );
}
