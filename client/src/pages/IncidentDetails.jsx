import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Activity } from 'lucide-react';
import IncidentTimeline from '../components/incidents/IncidentTimeline.jsx';
import { IncidentStatus } from '../components/incidents/IncidentTable.jsx';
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
        if (!controller.signal.aborted) { setError(error.response?.data?.error || 'Unable to load incident.'); if (error.response?.status === 404) { setIncident(null); open = false; } }
      } finally {
        if (!controller.signal.aborted) { setLoading(false); if (open) timer = setTimeout(refresh, 5000); }
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id]);

  return <main className="min-h-screen bg-muted px-6 py-10"><div className="mx-auto max-w-3xl">
    <header className="flex items-center justify-between"><Link to="/dashboard" className="flex items-center gap-2 text-xl font-semibold"><Activity className="size-7 text-emerald-600" /> Pulse</Link><Link to="/incidents" className="text-sm font-medium">All incidents</Link></header>
    {loading && <p role="status" className="mt-8 text-sm text-muted-foreground">Loading incident…</p>}
    {error && <p role="alert" className="mt-5 text-sm text-destructive">{error}</p>}
    {!loading && incident && <section className="mt-8 rounded-xl border bg-card p-6 shadow-sm sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-3xl font-bold tracking-tight">{incident.monitor.name}</h1><p className="mt-2 text-sm text-muted-foreground">{incident.monitor.endpoint} · {incident.reason}</p></div><IncidentStatus status={incident.status} /></div>
      <Link to={`/monitors/${incident.monitor._id}`} className="mt-4 inline-block text-sm font-medium underline">View monitor</Link>
      <h2 className="mt-7 border-t pt-5 text-xl font-semibold">Incident timeline</h2><IncidentTimeline incident={incident} />
    </section>}
  </div></main>;
}
