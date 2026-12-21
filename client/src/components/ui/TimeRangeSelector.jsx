const RANGES = ['1h', '24h', '7d', '30d'];

export default function TimeRangeSelector({ value, onChange, id = 'time-range' }) {
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-sm font-medium">
      Time range
      <select id={id} value={value} onChange={event => onChange(event.target.value)} className="rounded-md border bg-background px-3 py-2">
        {RANGES.map(range => <option key={range} value={range}>{range}</option>)}
      </select>
    </label>
  );
}
