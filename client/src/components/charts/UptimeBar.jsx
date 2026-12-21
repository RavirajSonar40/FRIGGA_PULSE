const colors = { HEALTHY: 'bg-emerald-500', DEGRADED: 'bg-amber-500', FAILED: 'bg-red-500', NO_DATA: 'bg-slate-600', UNKNOWN: 'bg-slate-400' };
const names = { HEALTHY: 'Healthy', DEGRADED: 'Slow', FAILED: 'Failures', NO_DATA: 'No data', UNKNOWN: 'Unclassified' };

export default function UptimeBar({ buckets }) {
  return <div><div className="flex gap-1" aria-label="Availability history">{buckets.map(bucket => {
    const label = `${new Date(bucket.bucketStart).toLocaleString()} – ${new Date(bucket.bucketEnd).toLocaleString()}: ${names[bucket.classification]}, ${bucket.eligibleChecks} eligible checks, ${bucket.uptimePercentage == null ? 'No data' : bucket.uptimePercentage.toFixed(2) + '% uptime'}`;
    return <div key={bucket.bucketStart} tabIndex={0} title={label} aria-label={label} className={`h-8 min-w-0 flex-1 rounded-sm outline-offset-2 focus:outline-2 ${colors[bucket.classification]}`} />;
  })}</div><div className="mt-3 flex flex-wrap gap-3">{Object.entries(names).map(([key, name]) => <span key={key} className="flex items-center gap-1 text-xs text-muted-foreground"><span className={`size-2.5 rounded-sm ${colors[key]}`} />{name}</span>)}</div></div>;
}
