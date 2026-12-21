const styles = {
  UNKNOWN: 'bg-slate-400/15 text-slate-200',
  UP: 'bg-emerald-400/15 text-emerald-300',
  DEGRADED: 'bg-amber-400/15 text-amber-300',
  DOWN: 'bg-rose-400/15 text-rose-300',
};

export default function StatusBadge({ status, isPaused }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${styles[status] || styles.UNKNOWN}`}>{status}</span>
      {isPaused && <span className="rounded-full border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">Paused</span>}
    </div>
  );
}
