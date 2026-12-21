import { useRef, useState } from 'react';

const defaults = { name: '', url: '', intervalSeconds: 30, timeoutMs: 5000, latencyThresholdMs: 500, failureThreshold: 3, recoveryThreshold: 2 };
const inputClass = 'mt-1.5 w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-2 focus:outline-ring';

export default function MonitorForm({ monitor, onSubmit, onCancel }) {
  const [form, setForm] = useState(() => Object.fromEntries(Object.keys(defaults).map(key => [key, monitor?.[key] ?? defaults[key]])));
  const [fields, setFields] = useState({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef(false);

  function update(event) {
    const { name, value } = event.target;
    setForm(previous => ({ ...previous, [name]: value }));
    setFields(previous => ({ ...previous, [name]: undefined }));
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    const data = { name: form.name.trim(), url: form.url.trim() };
    const invalid = {};
    if (!data.name || data.name.length > 120) invalid.name = 'Enter a name between 1 and 120 characters.';
    try {
      const url = new URL(data.url);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || data.url.includes('#') || data.url.length > 2048) throw new Error();
    } catch { invalid.url = 'Enter an HTTP or HTTPS URL without credentials or a fragment.'; }

    for (const [key, min, max] of [
      ['intervalSeconds', 15, 300], ['timeoutMs', 1000, 10000],
      ['latencyThresholdMs', 0, 10000], ['failureThreshold', 1, 5], ['recoveryThreshold', 1, 3],
    ]) {
      const value = Number(form[key]);
      data[key] = value;
      if (!Number.isFinite(value) || value < min || value > max || (['intervalSeconds', 'failureThreshold', 'recoveryThreshold'].includes(key) && !Number.isInteger(value))) {
        invalid[key] = `Enter a value between ${min} and ${max}.`;
      }
    }
    if (data.latencyThresholdMs <= 0 || data.latencyThresholdMs >= data.timeoutMs) {
      invalid.latencyThresholdMs = 'Latency threshold must be positive and lower than timeout.';
    }
    setFields(invalid);
    setError('');
    if (Object.keys(invalid).length) return;

    if (monitor) {
      for (const key of Object.keys(data)) {
        if (data[key] === monitor[key]) delete data[key];
      }
      if (!Object.keys(data).length) {
        setError('Change at least one configuration field.');
        return;
      }
    }

    pending.current = true;
    setSubmitting(true);
    try { await onSubmit(data); }
    catch (error) {
      setFields(error.response?.data?.fields || {});
      setError(error.response?.data?.error || 'Unable to save monitor. Please try again.');
    } finally {
      pending.current = false;
      setSubmitting(false);
    }
  }

  function field(name, label, type, options = {}) {
    return (
      <div>
        <label htmlFor={name} className="text-sm font-medium">{label}</label>
        <input id={name} name={name} type={type} value={form[name]} onChange={update} className={inputClass}
          aria-invalid={Boolean(fields[name])} aria-describedby={fields[name] ? `${name}-error` : undefined} {...options} />
        {fields[name] && <p id={`${name}-error`} className="mt-1 text-sm text-destructive">{fields[name]}</p>}
      </div>
    );
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-4" aria-busy={submitting}>
      {field('name', 'Monitor name', 'text', { maxLength: 120 })}
      {field('url', 'Endpoint URL', 'url', { placeholder: 'https://api.example.com/health' })}
      <p className="text-xs text-muted-foreground">Method: GET</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="intervalSeconds" className="text-sm font-medium">Check interval</label>
          <select id="intervalSeconds" name="intervalSeconds" value={form.intervalSeconds} onChange={update} className={inputClass}>
            {[15, 30, 60, 120, 300].map(value => <option key={value} value={value}>{value} seconds</option>)}
          </select>
          {fields.intervalSeconds && <p className="mt-1 text-sm text-destructive">{fields.intervalSeconds}</p>}
        </div>
        {field('timeoutMs', 'Timeout (ms)', 'number', { min: 1000, max: 10000, step: 'any' })}
        {field('latencyThresholdMs', 'Latency threshold (ms)', 'number', { min: 1, step: 'any' })}
        {field('failureThreshold', 'Failure threshold', 'number', { min: 1, max: 5 })}
        {field('recoveryThreshold', 'Recovery threshold', 'number', { min: 1, max: 3 })}
      </div>
      {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-3 pt-2">
        <button disabled={submitting} type="submit" className="rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-60">{submitting ? 'Saving…' : monitor ? 'Save changes' : 'Create monitor'}</button>
        <button disabled={submitting} type="button" onClick={onCancel} className="rounded-md border px-4 py-2.5 text-sm font-medium disabled:opacity-60">Cancel</button>
      </div>
    </form>
  );
}
