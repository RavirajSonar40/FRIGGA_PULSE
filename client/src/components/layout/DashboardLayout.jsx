import { useState } from 'react';
import { Activity, LayoutDashboard, List, Siren, Menu, X, LogOut } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.js';

const links = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/monitors', label: 'Monitors', icon: List },
  { to: '/incidents', label: 'Incidents', icon: Siren },
];

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const section = pathname.startsWith('/monitors') ? 'Monitors' : pathname.startsWith('/incidents') ? 'Incidents' : 'Overview';
  async function signOut() {
    try { setError(''); await logout(); } catch { setError('Unable to log out. Please try again.'); }
  }
  return <div className="min-h-screen bg-background text-foreground lg:flex">
    {open && <button className="fixed inset-0 z-30 bg-black/70 lg:hidden" aria-label="Close navigation" onClick={() => setOpen(false)} />}
    <aside className={`${open ? 'translate-x-0' : '-translate-x-full'} fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-border bg-[var(--sidebar)] transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0`} aria-label="Main navigation">
      <div className="flex h-19 items-center justify-between border-b border-border px-6"><Link to="/dashboard" onClick={() => setOpen(false)} className="flex items-center gap-3 text-xl font-bold tracking-tight"><span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground"><Activity className="size-5" /></span> Pulse</Link><button className="rounded-md p-2 lg:hidden" aria-label="Close menu" onClick={() => setOpen(false)}><X className="size-5" /></button></div>
      <div className="px-4 pt-7"><p className="px-3 pb-3 text-[11px] font-bold uppercase tracking-[.18em] text-muted-foreground">Workspace</p><nav className="space-y-1">{links.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} onClick={() => setOpen(false)} className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${isActive ? 'bg-primary/12 text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`}><Icon className="size-4" aria-hidden="true" />{label}</NavLink>)}</nav></div>
      <div className="mt-auto border-t border-border p-4"><div className="min-w-0 px-3 py-2"><p className="truncate text-sm font-semibold">{user?.name}</p><p className="truncate text-xs text-muted-foreground">{user?.email}</p></div><button onClick={signOut} className="mt-2 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"><LogOut className="size-4" />Log out</button>{error && <p role="alert" className="px-3 text-xs text-destructive">{error}</p>}</div>
    </aside>
    <div className="min-w-0 flex-1"><header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur sm:px-8"><button className="rounded-md p-2 lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}><Menu className="size-5" /></button><div className="text-sm text-muted-foreground">Workspace <span className="mx-2 text-border">/</span> <span className="font-semibold text-foreground">{section}</span></div><div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground"><span className="size-2 rounded-full bg-emerald-400" />Pulse monitoring</div></header><div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8 lg:py-10"><Outlet /></div></div>
  </div>;
}
