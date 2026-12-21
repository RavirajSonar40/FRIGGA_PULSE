import { api } from './api.js';

export const incidentService = {
  async list(params, signal) { return (await api.get('/incidents', { params, signal })).data; },
  async details(id, signal) { return (await api.get(`/incidents/${id}`, { signal })).data.incident; },
  async forMonitor(id, params, signal) { return (await api.get(`/monitors/${id}/incidents`, { params, signal })).data; },
};
