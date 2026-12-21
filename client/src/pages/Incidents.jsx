import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import IncidentTable from '../components/incidents/IncidentTable.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import LoadingState from '../components/ui/LoadingState.jsx';
import ErrorState from '../components/ui/ErrorState.jsx';
import { incidentService } from '../services/incident.service.js';
import { monitorService } from '../services/monitor.service.js';

export default function Incidents() {
  const [params] = useSearchParams();
  const [filters, setFilters] = useState(() => ({
    page: 1,
    limit: 10,
    sort: 'newest',
    status: params.get('status') || undefined,
    monitorId: params.get('monitorId') || undefined,
  }));
  const [revision, setRevision] = useState(0);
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
  }, [revision]);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    setLoading(true);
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
  }, [filters, revision]);

  const change = (key, value) => setFilters(previous => ({ ...previous, [key]: value || undefined, page: 1 }));
  return <main>
    <PageHeader title="Incidents" description="Outages confirmed by consecutive failed checks, with observed downtime and recovery confirmation. Open incidents refresh automatically." />
    <section className="mt-5 overflow-hidden rounded-xl border bg-card shadow-sm" aria-label="Incidents list">
      <div className="flex flex-wrap gap-4 p-4">
        <label className="text-sm font-medium">Status
          <select className="ml-2 rounded-md border bg-background p-2" value={filters.status || ''} onChange={e => change('status', e.target.value)}>
            <option value="">All statuses</option><option>OPEN</option><option>RESOLVED</option>
          </select>
        </label>
        <label className="text-sm font-medium">Monitor
          <select className="ml-2 rounded-md border bg-background p-2" value={filters.monitorId || ''} onChange={e => change('monitorId', e.target.value)}>
            <option value="">All monitors</option>{monitors.map(monitor => <option value={monitor._id} key={monitor._id}>{monitor.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">Sort
          <select className="ml-2 rounded-md border bg-background p-2" value={filters.sort} onChange={e => change('sort', e.target.value)}>
            <option value="newest">Newest</option><option value="oldest">Oldest</option>
          </select>
        </label>
      </div>
      {monitorError && <ErrorState message={monitorError} className="mx-4 mb-4" />}
      {error && <ErrorState message={error} onRetry={() => setRevision(value => value + 1)} className="m-4" />}
      {loading && !data ? <LoadingState label="Loading incidents…" className="border-t" /> : data && <IncidentTable incidents={data.incidents} />}
      {!loading && data && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t p-4 text-sm">
          <span>{data.pagination.total} incidents · Page {data.pagination.page} of {Math.max(1, data.pagination.totalPages)}</span>
          <div className="flex gap-2">
            <button type="button" disabled={filters.page <= 1} onClick={() => setFilters(p => ({ ...p, page: p.page - 1 }))} className="rounded-md border px-3 py-2 disabled:opacity-40">Previous</button>
            <button type="button" disabled={filters.page >= data.pagination.totalPages} onClick={() => setFilters(p => ({ ...p, page: p.page + 1 }))} className="rounded-md border px-3 py-2 disabled:opacity-40">Next</button>
          </div>
        </div>
      )}
    </section>
  </main>;
}
