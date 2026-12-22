import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import MonitorForm from '../components/monitors/MonitorForm.jsx';
import MonitorTable from '../components/monitors/MonitorTable.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import LoadingState from '../components/ui/LoadingState.jsx';
import ErrorState from '../components/ui/ErrorState.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import { useMonitors } from '../hooks/useMonitors.js';
import { monitorService } from '../services/monitor.service.js';

const filterClass = 'rounded-md border bg-background px-3 py-2 text-sm';

export default function Monitors() {
  const [filters, setFilters] = useState({ page: 1, limit: 10, search: '', status: undefined, isPaused: undefined, sort: 'newest' });
  const [search, setSearch] = useState('');
  const [params] = useSearchParams();
  const [creating, setCreating] = useState(() => params.get('create') === '1');
  const { data, loading, error, refresh } = useMonitors(filters);
  const navigate = useNavigate();

  function changeFilter(key, value) {
    setFilters(previous => ({ ...previous, [key]: value || undefined, page: 1 }));
  }

  async function create(configuration) {
    const monitor = await monitorService.create(configuration);
    navigate(`/monitors/${monitor._id}`);
  }

  const pagination = data?.pagination;
  return (
    <main className="min-w-0 max-w-full overflow-x-hidden">
      <PageHeader title="Monitors" description="Manage the endpoints you want to track. Availability reflects confirmed state; paused monitors are listed separately."
        actions={!creating && (
          <button type="button" onClick={() => setCreating(true)} className="flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground">
            <Plus className="size-4" aria-hidden="true" /> Add monitor
          </button>
        )} />
      {creating && <section className="mt-5 rounded-xl border bg-card p-6 shadow-sm" aria-labelledby="create-monitor-heading">
        <h2 id="create-monitor-heading" className="mb-4 text-lg font-semibold">Create monitor</h2>
        <MonitorForm onSubmit={create} onCancel={() => setCreating(false)} />
      </section>}
      <section className="mt-5 min-w-0 max-w-full overflow-hidden rounded-xl border bg-card shadow-sm" aria-label="Monitors list">
        <form aria-label="Filter monitors" onSubmit={event => { event.preventDefault(); changeFilter('search', search.trim()); }} className="flex flex-wrap items-end gap-3 p-4">
          <div className="flex min-w-48 flex-1 flex-col gap-1">
            <label htmlFor="search" className="text-xs font-medium">Search</label>
            <input id="search" value={search} maxLength={120} onChange={event => setSearch(event.target.value)} placeholder="Name or URL" className={filterClass} />
          </div>
          <button type="submit" className="rounded-md border px-4 py-2 text-sm font-medium">Search</button>
          <div className="flex flex-col gap-1">
            <label htmlFor="status" className="text-xs font-medium">Status</label>
            <select id="status" value={filters.status || ''} onChange={event => changeFilter('status', event.target.value)} className={filterClass}>
              <option value="">All statuses</option>{['UNKNOWN', 'UP', 'DEGRADED', 'DOWN'].map(status => <option key={status}>{status}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="paused" className="text-xs font-medium">State</label>
            <select id="paused" value={filters.isPaused || ''} onChange={event => changeFilter('isPaused', event.target.value)} className={filterClass}>
              <option value="">All monitors</option><option value="false">Active</option><option value="true">Paused</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="sort" className="text-xs font-medium">Sort</label>
            <select id="sort" value={filters.sort} onChange={event => changeFilter('sort', event.target.value)} className={filterClass}>
              <option value="newest">Newest</option><option value="oldest">Oldest</option>
            </select>
          </div>
        </form>
        {loading ? <LoadingState label="Loading monitors…" className="border-t" /> :
          error ? <ErrorState message={error} onRetry={refresh} className="m-4" /> :
          data?.monitors.length ? <MonitorTable monitors={data.monitors} /> :
          <EmptyState className="border-t" title="No monitors found" description="Add an endpoint or adjust your filters."
            action={<Link to="/monitors?create=1" onClick={() => setCreating(true)} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Add monitor</Link>} />}
        {!loading && !error && pagination && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t p-4 text-sm">
            <p className="text-muted-foreground">{pagination.total} monitors · Page {pagination.page} of {Math.max(1, pagination.totalPages)}</p>
            <div className="flex gap-2">
              <button type="button" disabled={pagination.page <= 1} onClick={() => setFilters(previous => ({ ...previous, page: previous.page - 1 }))} className="rounded-md border px-3 py-2 disabled:opacity-40">Previous</button>
              <button type="button" disabled={pagination.page >= pagination.totalPages} onClick={() => setFilters(previous => ({ ...previous, page: previous.page + 1 }))} className="rounded-md border px-3 py-2 disabled:opacity-40">Next</button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
