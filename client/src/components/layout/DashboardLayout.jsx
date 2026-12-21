import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.js';
import Sidebar from './Sidebar.jsx';
import Header from './Header.jsx';

function sectionFor(pathname) {
  if (pathname.startsWith('/monitors')) return 'Monitors';
  if (pathname.startsWith('/incidents')) return 'Incidents';
  return 'Overview';
}

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const section = sectionFor(pathname);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <div className="min-h-screen bg-background text-foreground lg:flex">
      <Sidebar open={open} onClose={() => setOpen(false)} onNavigate={() => setOpen(false)} onLogout={logout} />
      <div className="min-w-0 flex-1">
        <Header section={section} user={user} menuOpen={open} onOpenMenu={() => setOpen(true)} />
        <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8 lg:py-10">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
