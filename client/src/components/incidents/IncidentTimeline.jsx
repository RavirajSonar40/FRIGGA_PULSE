import { formatDuration } from './IncidentTable.jsx';

export default function IncidentTimeline({ incident }) {
  const delay = (start, end) => start && end ? formatDuration((new Date(end) - new Date(start)) / 1000) : '—';
  return <div>
    <ol className="mt-5 space-y-5 border-l pl-5">
      {[
        ['First observed failure', incident.startedAt], ['Outage confirmed', incident.detectedAt],
        ['First success in confirmed recovery', incident.recoveredAt], ['Recovery confirmed', incident.resolvedAt],
      ].map(([label, value]) => <li key={label}><p className="text-sm font-medium">{label}</p><p className="text-sm text-muted-foreground">{value ? new Date(value).toLocaleString() : 'Pending'}</p></li>)}
    </ol>
    <dl className="mt-6 grid gap-4 border-t pt-5 sm:grid-cols-3">
      {[
        ['Observed downtime', incident.status === 'OPEN' ? 'Ongoing' : formatDuration(incident.downtimeSeconds)],
        ['Detection delay', delay(incident.startedAt, incident.detectedAt)],
        ['Recovery confirmation delay', delay(incident.recoveredAt, incident.resolvedAt)],
      ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 font-medium">{value}</dd></div>)}
    </dl>
    <p className="mt-4 text-xs text-muted-foreground">Observed downtime may include periods when monitoring was paused or unavailable.</p>
  </div>;
}
