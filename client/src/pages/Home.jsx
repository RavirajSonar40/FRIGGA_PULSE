import { useEffect, useState } from 'react';
import { Activity } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { api } from '../services/api.js';

export default function Home() {
  const [status, setStatus] = useState('Checking connection…');
  const { user, initializing } = useAuth();

  useEffect(() => {
    const controller = new AbortController();
    api.get('/health', { signal: controller.signal })
      .then(() => setStatus('Connected'))
      .catch(error => {
        if (controller.signal.aborted) return;
        setStatus(error.response?.data?.application === 'up' ? 'Connected · database unavailable' : 'Backend unavailable');
      });
    return () => controller.abort();
  }, []);

  return (
    <main className="min-h-screen grid place-items-center bg-muted px-6">
      <section className="w-full max-w-md rounded-xl border bg-card p-8 shadow-sm">
        <Activity className="mb-5 size-9 text-emerald-600" aria-hidden="true" />
        <h1 className="text-4xl font-bold tracking-tight">Pulse</h1>
        <p className="mt-2 text-muted-foreground">Know when your APIs slow down, fail and recover.</p>
        <p className="mt-5 text-sm leading-6 text-muted-foreground">Schedule real HTTP checks, track response times, and investigate incidents confirmed by consecutive observations.</p>
        <div className="mt-8 border-t pt-5">
          <p className="text-sm font-medium">Backend connection</p>
          <p role="status" className="mt-1 text-sm text-muted-foreground">{status}</p>
        </div>
        {!initializing && (
          <div className="mt-6 flex gap-3">
            {user ? <Link to="/dashboard" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Dashboard</Link> : <>
              <Link to="/login" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Sign in</Link>
              <Link to="/register" className="rounded-md border px-4 py-2 text-sm font-medium">Create account</Link>
            </>}
          </div>
        )}
      </section>
    </main>
  );
}
