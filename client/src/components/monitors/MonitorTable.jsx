import { Link } from 'react-router-dom';
import StatusBadge from './StatusBadge.jsx';

export default function MonitorTable({ monitors }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted text-muted-foreground"><tr>
          <th scope="col" className="px-4 py-3 font-medium">Monitor</th>
          <th scope="col" className="px-4 py-3 font-medium">Availability</th>
          <th scope="col" className="px-4 py-3 font-medium">Interval</th>
          <th scope="col" className="px-4 py-3 font-medium"><span className="sr-only">Actions</span></th>
        </tr></thead>
        <tbody className="divide-y">
          {monitors.map(monitor => (
            <tr key={monitor._id}>
              <td className="max-w-80 px-4 py-4"><Link to={`/monitors/${monitor._id}`} className="font-medium underline-offset-4 hover:underline">{monitor.name}</Link><p className="mt-1 truncate text-xs text-muted-foreground" title={monitor.url}>{monitor.url}</p></td>
              <td className="px-4 py-4"><StatusBadge status={monitor.status} isPaused={monitor.isPaused} /></td>
              <td className="whitespace-nowrap px-4 py-4 text-muted-foreground">{monitor.intervalSeconds}s</td>
              <td className="px-4 py-4 text-right"><Link to={`/monitors/${monitor._id}`} className="rounded-md border px-3 py-2 text-sm font-medium">Manage<span className="sr-only"> {monitor.name}</span></Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
