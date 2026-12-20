const styles = {
  UNKNOWN: 'bg-slate-100 text-slate-700',
  UP: 'bg-emerald-100 text-emerald-800',
  DEGRADED: 'bg-amber-100 text-amber-800',
  DOWN: 'bg-red-100 text-red-800',
};

export default function StatusBadge({ status, isPaused }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${styles[status] || styles.UNKNOWN}`}>{status}</span>
      {isPaused && <span className="rounded-full border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">Paused</span>}
    </div>
  );
}
