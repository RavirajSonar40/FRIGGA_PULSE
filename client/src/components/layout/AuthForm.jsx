import { useRef, useState } from 'react';
import { Activity } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.js';

const inputClass = 'mt-1.5 w-full rounded-md border bg-background px-3 py-2.5 text-sm placeholder:text-muted-foreground/70 aria-[invalid=true]:border-destructive';

export default function AuthForm({ mode }) {
  const registering = mode === 'register';
  const { user, initializing, login, register } = useAuth();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [fields, setFields] = useState({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef(false);

  if (initializing) return <main className="grid min-h-screen place-items-center bg-background" role="status">Checking session…</main>;
  if (user) return <Navigate to="/dashboard" replace />;

  function update(event) {
    const { name, value } = event.target;
    setForm(previous => ({ ...previous, [name]: value }));
    setFields(previous => ({ ...previous, [name]: undefined }));
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    const invalid = {};
    if (registering && (form.name.trim().length < 2 || form.name.trim().length > 80)) invalid.name = 'Enter a name between 2 and 80 characters.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) invalid.email = 'Enter a valid email address.';
    if (form.password.length < 8) invalid.password = 'Use at least 8 characters.';
    else if (new TextEncoder().encode(form.password).length > 72) invalid.password = 'Password must not exceed 72 UTF-8 bytes.';
    setFields(invalid);
    setError('');
    if (Object.keys(invalid).length) return;

    pending.current = true;
    setSubmitting(true);
    try {
      const credentials = { email: form.email.trim(), password: form.password };
      if (registering) await register({ ...credentials, name: form.name.trim() });
      else await login(credentials);
    } catch (error) {
      setFields(error.response?.data?.fields || {});
      setError(error.response?.data?.error || 'Unable to connect. Please try again.');
    } finally {
      pending.current = false;
      setSubmitting(false);
    }
  }

  function field(name, label, type, autoComplete, hint) {
    const errorId = `${name}-error`;
    const hintId = `${name}-hint`;
    const describedBy = [fields[name] ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;
    return (
      <div>
        <label htmlFor={name} className="text-sm font-medium">{label}</label>
        <input id={name} name={name} type={type} value={form[name]} onChange={update}
          autoComplete={autoComplete} className={inputClass}
          aria-invalid={Boolean(fields[name])} aria-describedby={describedBy} />
        {hint && <p id={hintId} className="mt-1 text-xs text-muted-foreground">{hint}</p>}
        {fields[name] && <p id={errorId} role="alert" className="mt-1 text-sm text-destructive">{fields[name]}</p>}
      </div>
    );
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 py-10 sm:px-6">
      <section className="w-full max-w-md rounded-xl border bg-card p-6 shadow-sm sm:p-8" aria-labelledby="auth-heading">
        <Link to="/" className="mb-7 inline-flex items-center gap-2 text-lg font-semibold">
          <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground"><Activity className="size-4" aria-hidden="true" /></span>
          Pulse
        </Link>
        <h1 id="auth-heading" className="text-3xl font-bold tracking-tight">{registering ? 'Create your account' : 'Welcome back'}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {registering ? 'Start monitoring API availability, response times and incidents.' : 'Sign in to view your monitors, analytics and incidents.'}
        </p>
        <form onSubmit={submit} noValidate className="mt-7 space-y-4" aria-busy={submitting}>
          {registering && field('name', 'Name', 'text', 'name')}
          {field('email', 'Email', 'email', 'email', 'Use the email address for your Pulse account.')}
          {field('password', 'Password', 'password', registering ? 'new-password' : 'current-password', registering ? 'At least 8 characters.' : undefined)}
          {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <button type="submit" disabled={submitting} className="w-full rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60">
            {submitting ? 'Please wait…' : registering ? 'Create account' : 'Sign in'}
          </button>
        </form>
        <p className="mt-6 text-center text-sm text-muted-foreground">
          {registering ? 'Already have an account?' : 'New to Pulse?'}{' '}
          <Link className="font-medium text-foreground underline underline-offset-4" to={registering ? '/login' : '/register'}>{registering ? 'Sign in' : 'Create an account'}</Link>
        </p>
      </section>
    </main>
  );
}
