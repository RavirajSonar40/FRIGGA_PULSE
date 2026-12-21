import { Link } from 'react-router-dom';

export function formatMetric(value, suffix = '') {
  return value == null ? 'No data' : `${Number(value.toFixed(2)).toLocaleString()}${suffix}`;
}

export function MetricCard({ label, value, suffix, detail, to, linkLabel }) {
  const body = (
    <>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight">{formatMetric(value, suffix)}</p>
      {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
      {to && linkLabel && <p className="mt-2 text-xs font-medium text-primary">{linkLabel} →</p>}
    </>
  );
  if (to) {
    return <Link to={to} className="block rounded-lg border bg-card p-4 transition-colors hover:border-primary/60">{body}</Link>;
  }
  return <div className="rounded-lg border bg-card p-4">{body}</div>;
}
