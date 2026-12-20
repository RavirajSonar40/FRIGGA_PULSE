import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, Plus } from 'lucide-react';
import MonitorForm from '../components/monitors/MonitorForm.jsx';
import MonitorTable from '../components/monitors/MonitorTable.jsx';
import { useMonitors } from '../hooks/useMonitors.js';
import { monitorService } from '../services/monitor.service.js';

const filterClass = 'rounded-md border bg-background px-3 py-2 text-sm';

export default function Monitors() {
  const [filters, setFilters] = useState({ page: 1, limit: 10, search: '', status: undefined, isPaused: undefined, sort: 'newest' });
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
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
    <main className="min-h-screen bg-muted px-6 py-10">
      <div className="mx-auto max-w-5xl">
        <header className="flex items-center justify-between">
          <Link to="/dashboard" className="flex items-center gap-2 text-xl font-semibold"><Activity className="size-7 text-emerald-600" /> Pulse</Link>
          <Link to="/dashboard" className="text-sm font-medium underline-offset-4 hover:underline">Dashboard</Link>
        </header>
        <div className="mt-9 flex flex-wrap items-center justify-between gap-4">
          <div><h1 className="text-3xl font-bold tracking-tight">Monitors</h1><p className="mt-1 text-sm text-muted-foreground">Manage the endpoints you want to track.</p></div>
          {!creating && <button onClick={() => setCreating(true)} className="flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground"><Plus className="size-4" aria-hidden="true" /> Add monitor</button>}
        </div>
        {creating && <section className="mt-5 rounded-xl border bg-card p-6 shadow-sm">
          <h2 className="mb-4 text-lg font-semibold">Create monitor</h2>
          <MonitorForm onSubmit={create} onCancel={() => setCreating(false)} />
        </section>}
        <section className="mt-5 overflow-hidden rounded-xl border bg-card shadow-sm">
          <form onSubmit={event => { event.preventDefault(); changeFilter('search', search.trim()); }} className="flex flex-wrap items-end gap-3 p-4">
            <div className="flex min-w-48 flex-1 flex-col gap-1"><label htmlFor="search" className="text-xs font-medium">Search</label><input id="search" value={search} maxLength={120} onChange={event => setSearch(event.target.value)} placeholder="Name or URL" className={filterClass} /></div>
            <button type="submit" className="rounded-md border px-4 py-2 text-sm font-medium">Search</button>
            <div className="flex flex-col gap-1"><label htmlFor="status" className="text-xs font-medium">Status</label><select id="status" value={filters.status || ''} onChange={event => changeFilter('status', event.target.value)} className={filterClass}><option value="">All statuses</option>{['UNKNOWN', 'UP', 'DEGRADED', 'DOWN'].map(status => <option key={status}>{status}</option>)}</select></div>
            <div className="flex flex-col gap-1"><label htmlFor="paused" className="text-xs font-medium">State</label><select id="paused" value={filters.isPaused || ''} onChange={event => changeFilter('isPaused', event.target.value)} className={filterClass}><option value="">All monitors</option><option value="false">Active</option><option value="true">Paused</option></select></div>
            <div className="flex flex-col gap-1"><label htmlFor="sort" className="text-xs font-medium">Sort</label><select id="sort" value={filters.sort} onChange={event => changeFilter('sort', event.target.value)} className={filterClass}><option value="newest">Newest</option><option value="oldest">Oldest</option></select></div>
          </form>
          {loading ? <p role="status" className="border-t p-8 text-center text-sm text-muted-foreground">Loading monitors…</p> :
            error ? <div role="alert" className="border-t p-6 text-sm text-destructive">{error} <button onClick={refresh} className="underline">Retry</button></div> :
            data?.monitors.length ? <MonitorTable monitors={data.monitors} /> :
            <div className="border-t p-12 text-center"><p className="font-medium">No monitors found</p><p className="mt-1 text-sm text-muted-foreground">Add an endpoint or adjust your filters.</p></div>}
          {!loading && !error && pagination && <div className="flex flex-wrap items-center justify-between gap-3 border-t p-4 text-sm">
            <p className="text-muted-foreground">{pagination.total} monitors · Page {pagination.page} of {Math.max(1, pagination.totalPages)}</p>
            <div className="flex gap-2">
              <button disabled={pagination.page <= 1} onClick={() => setFilters(previous => ({ ...previous, page: previous.page - 1 }))} className="rounded-md border px-3 py-2 disabled:opacity-40">Previous</button>
              <button disabled={pagination.page >= pagination.totalPages} onClick={() => setFilters(previous => ({ ...previous, page: previous.page + 1 }))} className="rounded-md border px-3 py-2 disabled:opacity-40">Next</button>
            </div>
          </div>}
        </section>
      </div>
    </main>
  );
}
