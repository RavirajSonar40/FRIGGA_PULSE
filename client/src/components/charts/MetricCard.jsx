export function formatMetric(value, suffix = '') {
  return value == null ? 'No data' : `${Number(value.toFixed(2)).toLocaleString()}${suffix}`;
}

export function MetricCard({ label, value, suffix, detail }) {
  return <div className="rounded-lg border bg-card p-4"><p className="text-sm text-muted-foreground">{label}</p>
    <p className="mt-2 text-2xl font-semibold tracking-tight">{formatMetric(value, suffix)}</p>
    {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}</div>;
}

export function RangeSelector({ value, onChange }) {
  return <label className="flex items-center gap-2 text-sm font-medium">Time range <select value={value} onChange={event => onChange(event.target.value)} className="rounded-md border bg-background px-3 py-2">
    {['1h','24h','7d','30d'].map(range => <option key={range} value={range}>{range}</option>)}
  </select></label>;
}
