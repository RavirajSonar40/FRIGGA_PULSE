import { useRef, useState } from 'react';
import { Activity } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';

export default function Dashboard() {
  const { user, logout } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);

  async function signOut() {
    if (pending.current) return;
    pending.current = true;
    setSubmitting(true);
    setError('');
    try { await logout(); }
    catch { setError('Unable to log out. Please try again.'); }
    finally { pending.current = false; setSubmitting(false); }
  }

  return (
    <main className="min-h-screen bg-muted px-6 py-10">
      <div className="mx-auto max-w-3xl">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xl font-semibold"><Activity className="size-7 text-emerald-600" /> Pulse</div>
          <button onClick={signOut} disabled={submitting} className="rounded-md border bg-card px-4 py-2 text-sm font-medium disabled:opacity-60">{submitting ? 'Logging out…' : 'Log out'}</button>
        </header>
        <section className="mt-10 rounded-xl border bg-card p-8 shadow-sm">
          <h1 className="text-3xl font-bold tracking-tight">Welcome, {user.name}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{user.email}</p>
          <div className="mt-6 flex flex-wrap gap-3 border-t pt-5">
            <Link to="/monitors" className="inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Manage monitors</Link>
            <Link to="/incidents" className="inline-block rounded-md border px-4 py-2 text-sm font-medium">View incidents</Link>
          </div>
          {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
        </section>
      </div>
    </main>
  );
}
