import { useEffect, useState } from 'react';
import { analyticsService } from '../services/analytics.service.js';

export function useAnalytics(id, range, revision = 0) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    setLoading(true);
    setError('');
    async function refresh() {
      try {
        const result = id ? await Promise.all([
          analyticsService.monitor(id, range, controller.signal),
          analyticsService.latency(id, range, controller.signal),
          analyticsService.uptime(id, range, controller.signal),
        ]) : [await analyticsService.overview(range, controller.signal)];
        if (!controller.signal.aborted) { setData({ key: `${id ?? 'overview'}:${range}`, metrics: result[0], latency: result[1], availability: result[2] }); setError(''); }
      } catch (error) {
        if (!controller.signal.aborted) setError(error.response?.data?.error || 'Unable to load analytics.');
      } finally {
        if (!controller.signal.aborted) { setLoading(false); timer = setTimeout(refresh, 10000); }
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id, range, revision]);
  return { data: data?.key === `${id ?? 'overview'}:${range}` ? data : null, loading, error };
}
