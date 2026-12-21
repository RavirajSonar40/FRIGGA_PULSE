import { api } from './api.js';

export const monitorService = {
  async list(params, signal) { return (await api.get('/monitors', { params, signal })).data; },
  async details(id, signal) { return (await api.get(`/monitors/${id}`, { signal })).data.monitor; },
  async create(data) { return (await api.post('/monitors', data)).data.monitor; },
  async update(id, data) { return (await api.patch(`/monitors/${id}`, data)).data.monitor; },
  async pause(id) { return (await api.post(`/monitors/${id}/pause`, {})).data.monitor; },
  async resume(id) { return (await api.post(`/monitors/${id}/resume`, {})).data.monitor; },
  async remove(id) { await api.delete(`/monitors/${id}`); },
  async check(id) { return (await api.post(`/monitors/${id}/check`, {}, { timeout: 30000 })).data.check; },
  async history(id, params, signal) { return (await api.get(`/monitors/${id}/checks`, { params, signal })).data; },
};
