import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';

export default function ProtectedRoute() {
  const { user, initializing } = useAuth();
  if (initializing) return <main className="grid min-h-screen place-items-center bg-muted" role="status">Checking session…</main>;
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}
