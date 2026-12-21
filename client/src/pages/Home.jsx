import { useEffect, useState } from 'react';
import { Activity, Gauge, Siren, ArrowRight, CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { api } from '../services/api.js';

const features = [
  {
    icon: Gauge,
    title: 'Availability tracking',
    description: 'Scheduled HTTP checks confirm whether your endpoints are UP, DEGRADED or DOWN using consecutive failure and recovery thresholds.',
  },
  {
    icon: Activity,
    title: 'Response-time analytics',
    description: 'Review check-based uptime, average latency and approximate P95 over 1h, 24h, 7d and 30d ranges, with missing data shown as unavailable.',
  },
  {
    icon: Siren,
    title: 'Incident timelines',
    description: 'Confirmed outages open incidents with first-failure, detection, recovery and resolution timestamps, including observed downtime and delays.',
  },
];

export default function Home() {
  const [status, setStatus] = useState('Checking connection…');
  const { user, initializing } = useAuth();

  useEffect(() => {
    const controller = new AbortController();
    api.get('/health', { signal: controller.signal })
      .then(() => { if (!controller.signal.aborted) setStatus('Connected'); })
      .catch(error => {
        if (controller.signal.aborted) return;
        setStatus(error.response?.data?.application === 'up' ? 'Connected · database unavailable' : 'Backend unavailable');
      });
    return () => controller.abort();
  }, []);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-5">
        <Link to="/" className="flex items-center gap-2 text-xl font-bold tracking-tight">
          <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground"><Activity className="size-5" aria-hidden="true" /></span>
          Pulse
        </Link>
        <nav aria-label="Account" className="flex items-center gap-3">
          {!initializing && (user
            ? <Link to="/dashboard" className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Open dashboard</Link>
            : <>
              <Link to="/login" className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground">Sign in</Link>
              <Link to="/register" className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Create account</Link>
            </>)}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl px-6 pb-16">
        <section className="grid items-center gap-10 py-12 lg:grid-cols-[1.1fr_.9fr] lg:py-20">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-primary">API monitoring &amp; uptime tracking</p>
            <h1 className="mt-3 text-4xl font-bold leading-tight tracking-tight sm:text-5xl">Know when your APIs slow down, fail and recover.</h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-muted-foreground">
              Pulse monitors your API endpoints with real HTTP checks, tracks availability and response times, and records confirmed incidents with clear timelines.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              {!initializing && (user
                ? <Link to="/dashboard" className="inline-flex items-center gap-2 rounded-md bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground">Open dashboard <ArrowRight className="size-4" aria-hidden="true" /></Link>
                : <>
                  <Link to="/register" className="inline-flex items-center gap-2 rounded-md bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground">Create free account <ArrowRight className="size-4" aria-hidden="true" /></Link>
                  <Link to="/login" className="rounded-md border px-5 py-3 text-sm font-medium">Sign in</Link>
                </>)}
            </div>
            <p className="mt-4 text-xs text-muted-foreground">No credit card required. This is a local assessment project.</p>
          </div>

          <div className="rounded-xl border bg-card p-6 shadow-sm sm:p-8">
            <h2 className="text-lg font-semibold">What Pulse measures</h2>
            <ul className="mt-4 space-y-3 text-sm">
              {[
                'Scheduled and manual HTTP checks against public endpoints',
                'Confirmed availability states: UP, DEGRADED, DOWN and UNKNOWN',
                'Check-based uptime with missing data shown as unavailable',
                'Average response time and clearly labelled approximate P95',
                'Incidents with detection, recovery and resolution timestamps',
              ].map(item => <li key={item} className="flex gap-3"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" /><span className="text-muted-foreground">{item}</span></li>)}
            </ul>
            <div className="mt-6 border-t pt-4">
              <p className="text-xs font-medium text-muted-foreground">Backend connection</p>
              <p role="status" className="mt-1 flex items-center gap-2 text-sm">
                <span aria-hidden="true" className={`size-2 rounded-full ${status === 'Connected' ? 'bg-emerald-400' : status === 'Checking connection…' ? 'bg-slate-400' : 'bg-amber-400'}`} />
                {status}
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="features-heading" className="border-t pt-12">
          <h2 id="features-heading" className="text-2xl font-semibold tracking-tight">Built around real monitoring data</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">No demo metrics: every screen reads from your own monitors, checks and incidents.</p>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {features.map(({ icon: Icon, title, description }) => (
              <article key={title} className="rounded-xl border bg-card p-6 shadow-sm">
                <span className="grid size-10 place-items-center rounded-lg bg-primary/12 text-primary"><Icon className="size-5" aria-hidden="true" /></span>
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
