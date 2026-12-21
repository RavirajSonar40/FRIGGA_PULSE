import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import IncidentTimeline from '../components/incidents/IncidentTimeline.jsx';
import { IncidentStatus } from '../components/incidents/IncidentTable.jsx';
import LoadingState from '../components/ui/LoadingState.jsx';
import ErrorState from '../components/ui/ErrorState.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import { incidentService } from '../services/incident.service.js';

export default function IncidentDetails() {
  const { id } = useParams();
  const [incident, setIncident] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    setIncident(null);
    setLoading(true);
    async function refresh() {
      let open = true;
      try {
        const result = await incidentService.details(id, controller.signal);
        if (!controller.signal.aborted) { setIncident(result); setError(''); open = result.status === 'OPEN'; }
      } catch (error) {
        if (!controller.signal.aborted) {
          setError(error.response?.data?.error || 'Unable to load incident.');
          if (error.response?.status === 404) { setIncident(null); open = false; }
        }
      } finally {
        if (!controller.signal.aborted) { setLoading(false); if (open) timer = setTimeout(refresh, 5000); }
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id]);

  return <main>
    <Link to="/incidents" className="text-sm font-medium text-primary hover:underline">← All incidents</Link>
    {loading && <LoadingState label="Loading incident…" className="mt-6" />}
    <ErrorState message={error} className="mt-5" />
    {!loading && !incident && !error && <EmptyState className="mt-6 rounded-xl border bg-card" title="Incident not found" description="It may have been removed along with its monitor."
      action={<Link to="/incidents" className="rounded-md border px-4 py-2 text-sm font-medium">Back to incidents</Link>} />}
    {!loading && incident && <section className="mt-6 rounded-xl border bg-card p-6 shadow-sm sm:p-8" aria-labelledby="incident-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-widest text-primary">Incident details</p>
          <h1 id="incident-heading" className="mt-2 break-words text-3xl font-bold tracking-tight">{incident.monitor.name}</h1>
          <p className="mt-2 break-all text-sm text-muted-foreground">{incident.monitor.endpoint}</p>
          <p className="mt-1 text-sm text-muted-foreground">Reason: <span className="font-medium text-foreground">{incident.reason}</span></p>
        </div>
        <IncidentStatus status={incident.status} />
      </div>
      <Link to={`/monitors/${incident.monitor._id}`} className="mt-4 inline-block text-sm font-medium text-primary underline underline-offset-4">View monitor</Link>
      {incident.status === 'OPEN' && <p role="status" className="mt-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">Open incident · this page refreshes automatically every 5 seconds.</p>}
      <h2 className="mt-7 border-t pt-5 text-xl font-semibold">Incident timeline</h2>
      <IncidentTimeline incident={incident} />
    </section>}
  </main>;
}
