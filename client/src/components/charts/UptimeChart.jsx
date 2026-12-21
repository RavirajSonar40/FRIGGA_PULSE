import UptimeBar from './UptimeBar.jsx';

export default function UptimeChart({ buckets }) {
  return <section className="rounded-lg border p-4"><h3 className="font-semibold">Historical availability</h3>
    <p className="mt-1 text-xs text-muted-foreground">A failed bucket contains observed failures. Missing buckets have no eligible checks.</p>
    <div className="mt-4"><UptimeBar buckets={buckets} /></div>
  </section>;
}
