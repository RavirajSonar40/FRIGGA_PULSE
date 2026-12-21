import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';

const timeLabel = value => new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function LatencyTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const bucket = payload[0].payload;
  return <div className="rounded-md border bg-card p-3 text-xs text-foreground shadow-sm">
    <p className="font-medium">{timeLabel(bucket.bucketStart)} – {timeLabel(bucket.bucketEnd)}</p>
    <p>Successful samples: {bucket.successfulSampleCount}</p>
    <p>Average: {bucket.averageResponseTimeMs == null ? 'No data' : `${bucket.averageResponseTimeMs.toFixed(2)} ms`}</p>
    <p>Approximate P95: {bucket.p95ResponseTimeMs == null ? 'No data' : `${bucket.p95ResponseTimeMs.toFixed(2)} ms`}</p>
  </div>;
}

export default function LatencyChart({ buckets }) {
  return <section className="rounded-lg border p-4"><h3 className="font-semibold">Historical response time</h3>
    {!buckets.some(bucket => bucket.successfulSampleCount > 0) ? <p className="py-10 text-center text-sm text-muted-foreground">No successful latency observations in this range.</p> :
      <div className="mt-4 h-64 min-w-0" role="img" aria-label="Average and approximate P95 response time by time bucket">
        <ResponsiveContainer width="100%" height="100%"><LineChart data={buckets} margin={{ left: 4, right: 10, top: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#2b394d" />
          <XAxis dataKey="bucketStart" tickFormatter={timeLabel} minTickGap={45} tick={{ fill: '#a5b4c8', fontSize: 11 }} stroke="#2b394d" />
          <YAxis unit=" ms" tick={{ fill: '#a5b4c8', fontSize: 11 }} stroke="#2b394d" width={65} />
          <Tooltip content={<LatencyTooltip />} />
          <Legend wrapperStyle={{ fontSize: 12, color: '#a5b4c8' }} />
          <Line dataKey="averageResponseTimeMs" name="Average" stroke="#34d399" strokeWidth={2} connectNulls={false} dot={{ r: 3 }} />
          <Line dataKey="p95ResponseTimeMs" name="Approx. P95" stroke="#94a3b8" strokeWidth={2} connectNulls={false} dot={{ r: 3 }} />
        </LineChart></ResponsiveContainer>
      </div>}
  </section>;
}
