import { Link } from 'react-router-dom';
import EmptyState from '../ui/EmptyState.jsx';

export function formatDuration(seconds) {
  if (seconds == null) return '—';
  const rounded = Math.max(0, Math.round(seconds * 1000) / 1000);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const remainder = Math.round((rounded % 60) * 1000) / 1000;
  return [hours && `${hours}h`, minutes && `${minutes}m`, `${remainder}s`].filter(Boolean).join(' ');
}

export function IncidentStatus({ status }) {
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${status === 'OPEN' ? 'bg-rose-400/15 text-rose-300' : 'bg-emerald-400/15 text-emerald-300'}`}>{status}</span>;
}

export default function IncidentTable({ incidents }) {
  if (!incidents?.length) return <EmptyState title="No incidents found" description="Incidents appear here when consecutive failed checks confirm an outage, or when you adjust the filters." />;
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm">
    <thead className="bg-muted text-muted-foreground"><tr>{['Monitor', 'Status', 'Reason', 'Started', 'Detected', 'Observed downtime', 'Details'].map(label => <th key={label} className="px-4 py-3 font-medium" scope="col">{label}</th>)}</tr></thead>
    <tbody className="divide-y">{incidents.map(incident => <tr key={incident._id}>
      <td className="px-4 py-4"><p className="font-medium">{incident.monitor.name}</p><p className="mt-1 text-xs text-muted-foreground">{incident.monitor.endpoint}</p></td>
      <td className="px-4 py-4"><IncidentStatus status={incident.status} /></td>
      <td className="px-4 py-4">{incident.reason}</td>
      <td className="whitespace-nowrap px-4 py-4">{new Date(incident.startedAt).toLocaleString()}</td>
      <td className="whitespace-nowrap px-4 py-4">{new Date(incident.detectedAt).toLocaleString()}</td>
      <td className="px-4 py-4">{incident.status === 'OPEN' ? 'Ongoing' : formatDuration(incident.downtimeSeconds)}</td>
      <td className="px-4 py-4"><Link className="rounded-md border px-3 py-2 font-medium" to={`/incidents/${incident._id}`}>View incident</Link></td>
    </tr>)}</tbody>
  </table></div>;
}
