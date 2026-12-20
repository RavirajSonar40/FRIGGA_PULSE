import { api } from './api.js';

export const authService = {
  async register(data) { return (await api.post('/auth/register', data)).data.user; },
  async login(data) { return (await api.post('/auth/login', data)).data.user; },
  async me(signal) { return (await api.get('/auth/me', { signal })).data.user; },
  async logout() { await api.post('/auth/logout', {}); },
};
