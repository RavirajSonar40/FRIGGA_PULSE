import { api } from './api.js';

export const analyticsService = {
  async overview(range, signal) { return (await api.get('/analytics/overview', { params: { range }, signal })).data; },
  async monitor(id, range, signal) { return (await api.get(`/monitors/${id}/analytics`, { params: { range }, signal })).data; },
  async latency(id, range, signal) { return (await api.get(`/monitors/${id}/analytics/latency`, { params: { range }, signal })).data; },
  async uptime(id, range, signal) { return (await api.get(`/monitors/${id}/analytics/uptime`, { params: { range }, signal })).data; },
};
