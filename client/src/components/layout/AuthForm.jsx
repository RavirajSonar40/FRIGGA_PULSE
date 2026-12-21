import { useRef, useState } from 'react';
import { Activity } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.js';

const inputClass = 'mt-1.5 w-full rounded-md border bg-background px-3 py-2.5 text-sm focus:outline-2 focus:outline-ring';

export default function AuthForm({ mode }) {
  const registering = mode === 'register';
  const { user, initializing, login, register } = useAuth();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [fields, setFields] = useState({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef(false);

  if (initializing) return <main className="grid min-h-screen place-items-center bg-muted" role="status">Checking session…</main>;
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

  function field(name, label, type, autoComplete) {
    return (
      <div>
        <label htmlFor={name} className="text-sm font-medium">{label}</label>
        <input id={name} name={name} type={type} value={form[name]} onChange={update}
          autoComplete={autoComplete} className={inputClass}
          aria-invalid={Boolean(fields[name])} aria-describedby={fields[name] ? `${name}-error` : undefined} />
        {fields[name] && <p id={`${name}-error`} className="mt-1 text-sm text-destructive">{fields[name]}</p>}
      </div>
    );
  }

  return (
    <main className="grid min-h-screen place-items-center bg-muted px-6 py-10">
      <section className="w-full max-w-md rounded-xl border bg-card p-8 shadow-sm">
        <Link to="/" className="mb-7 flex items-center gap-2 text-lg font-semibold"><Activity className="size-6 text-emerald-600" /> Pulse</Link>
        <h1 className="text-3xl font-bold tracking-tight">{registering ? 'Create your account' : 'Welcome back'}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{registering ? 'Get started with API monitoring.' : 'Sign in to your Pulse account.'}</p>
        <form onSubmit={submit} noValidate className="mt-7 space-y-4" aria-busy={submitting}>
          {registering && field('name', 'Name', 'text', 'name')}
          {field('email', 'Email', 'email', 'email')}
          {field('password', 'Password', 'password', registering ? 'new-password' : 'current-password')}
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
