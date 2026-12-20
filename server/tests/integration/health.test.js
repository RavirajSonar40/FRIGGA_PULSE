import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../../src/app.js';

const app = createApp();

const readyState = vi.spyOn(mongoose.connection, 'readyState', 'get');

describe('GET /api/health', () => {
  it('reports a healthy application when MongoDB is connected', async () => {
    readyState.mockReturnValue(1);
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok', application: 'up', database: 'connected' });
  });

  it('reports degraded status when MongoDB is disconnected', async () => {
    readyState.mockReturnValue(0);
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: 'degraded', application: 'up', database: 'disconnected' });
  });
});
