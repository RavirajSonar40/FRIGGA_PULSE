import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity } from 'lucide-react';
import IncidentTable from '../components/incidents/IncidentTable.jsx';
import { incidentService } from '../services/incident.service.js';
import { monitorService } from '../services/monitor.service.js';

export default function Incidents() {
  const [filters, setFilters] = useState({ page: 1, limit: 10, sort: 'newest' });
  const [monitors, setMonitors] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [monitorError, setMonitorError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    monitorService.list({ limit: 100 }, controller.signal)
      .then(result => { if (!controller.signal.aborted) setMonitors(result.monitors); })
      .catch(() => { if (!controller.signal.aborted) setMonitorError('Unable to load monitor filters.'); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    setLoading(true);
    setData(null);
    async function refresh() {
      try {
        const result = await incidentService.list(filters, controller.signal);
        if (!controller.signal.aborted) { setData(result); setError(''); }
      } catch (error) {
        if (!controller.signal.aborted) setError(error.response?.data?.error || 'Unable to load incidents.');
      } finally {
        if (!controller.signal.aborted) { setLoading(false); timer = setTimeout(refresh, 5000); }
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [filters]);

  const change = (key, value) => setFilters(previous => ({ ...previous, [key]: value || undefined, page: 1 }));
  return <main className="min-h-screen bg-muted px-6 py-10"><div className="mx-auto max-w-5xl">
    <header className="flex items-center justify-between"><Link to="/dashboard" className="flex items-center gap-2 text-xl font-semibold"><Activity className="size-7 text-emerald-600" /> Pulse</Link><Link to="/monitors" className="text-sm font-medium">Monitors</Link></header>
    <h1 className="mt-9 text-3xl font-bold tracking-tight">Incidents</h1>
    <section className="mt-5 overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="flex flex-wrap gap-4 p-4">
        <label className="text-sm font-medium">Status <select className="ml-2 rounded-md border bg-background p-2" value={filters.status || ''} onChange={e => change('status', e.target.value)}><option value="">All statuses</option><option>OPEN</option><option>RESOLVED</option></select></label>
        <label className="text-sm font-medium">Monitor <select className="ml-2 rounded-md border bg-background p-2" value={filters.monitorId || ''} onChange={e => change('monitorId', e.target.value)}><option value="">All monitors</option>{monitors.map(monitor => <option value={monitor._id} key={monitor._id}>{monitor.name}</option>)}</select></label>
        <label className="text-sm font-medium">Sort <select className="ml-2 rounded-md border bg-background p-2" value={filters.sort} onChange={e => change('sort', e.target.value)}><option value="newest">Newest</option><option value="oldest">Oldest</option></select></label>
      </div>
      {monitorError && <p role="alert" className="px-4 text-sm text-destructive">{monitorError}</p>}
      {error && <p role="alert" className="p-4 text-sm text-destructive">{error}</p>}
      {loading ? <p role="status" className="p-6 text-sm text-muted-foreground">Loading incidents…</p> : data && <IncidentTable incidents={data.incidents} />}
      {!loading && data && <div className="flex items-center justify-between border-t p-4 text-sm">
        <span>{data.pagination.total} incidents · Page {data.pagination.page} of {Math.max(1, data.pagination.totalPages)}</span>
        <div className="flex gap-2"><button disabled={filters.page <= 1} onClick={() => setFilters(p => ({ ...p, page: p.page - 1 }))} className="rounded-md border px-3 py-2 disabled:opacity-40">Previous</button><button disabled={filters.page >= data.pagination.totalPages} onClick={() => setFilters(p => ({ ...p, page: p.page + 1 }))} className="rounded-md border px-3 py-2 disabled:opacity-40">Next</button></div>
      </div>}
    </section>
  </div></main>;
}
