import { useEffect, useState } from 'react';
import { monitorService } from '../services/monitor.service.js';

export function useMonitors(filters) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    monitorService.list(filters, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(error => {
        if (!controller.signal.aborted) setError(error.response?.data?.error || 'Unable to load monitors.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filters, revision]);

  return { data, loading, error, refresh: () => setRevision(value => value + 1) };
}
