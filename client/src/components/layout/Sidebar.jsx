import { useState } from 'react';
import { Activity, LayoutDashboard, List, Siren, X, LogOut } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';

const links = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/monitors', label: 'Monitors', icon: List },
  { to: '/incidents', label: 'Incidents', icon: Siren },
];

export default function Sidebar({ open, onClose, onNavigate, onLogout }) {
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState('');

  async function signOut() {
    if (loggingOut) return;
    setLoggingOut(true);
    setError('');
    try {
      await onLogout();
    } catch {
      setError('Unable to log out. Please try again.');
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <>
      {open && <button type="button" className="fixed inset-0 z-30 cursor-default bg-black/70 lg:hidden" aria-label="Close navigation" tabIndex={-1} onClick={onClose} />}
      <aside id="app-sidebar" aria-label="Main navigation"
        className={`${open ? 'translate-x-0' : '-translate-x-full'} fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-border bg-[var(--sidebar)] transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0`}>
        <div className="flex h-19 items-center justify-between border-b border-border px-6">
          <Link to="/dashboard" onClick={onNavigate} className="flex items-center gap-3 text-xl font-bold tracking-tight">
            <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground"><Activity className="size-5" aria-hidden="true" /></span>
            Pulse
          </Link>
          <button type="button" className="rounded-md p-2 lg:hidden" aria-label="Close menu" onClick={onClose}><X className="size-5" aria-hidden="true" /></button>
        </div>
        <div className="px-4 pt-7">
          <p className="px-3 pb-3 text-[11px] font-bold uppercase tracking-[.18em] text-muted-foreground">Workspace</p>
          <nav aria-label="Primary">
            <ul className="space-y-1">
              {links.map(({ to, label, icon: Icon }) => (
                <li key={to}>
                  <NavLink to={to} onClick={onNavigate}
                    className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${isActive ? 'bg-primary/12 text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`}>
                    {({ isActive }) => (
                      <>
                        <Icon className="size-4" aria-hidden="true" />
                        <span>{label}</span>
                        {isActive && <span className="sr-only">(current page)</span>}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="mt-auto border-t border-border p-4">
          <button type="button" onClick={signOut} disabled={loggingOut}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-60">
            <LogOut className="size-4" aria-hidden="true" />{loggingOut ? 'Logging out…' : 'Log out'}
          </button>
          {error && <p role="alert" className="mt-2 px-3 text-xs text-destructive">{error}</p>}
        </div>
      </aside>
    </>
  );
}
