import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './config/env.js';
import authRouter from './modules/auth/auth.routes.js';
import monitorRouter from './modules/monitors/monitor.routes.js';
import incidentRouter from './modules/incidents/incident.routes.js';
import analyticsRouter from './modules/analytics/analytics.routes.js';
import { monitoringEngine as defaultMonitoringEngine } from './monitoring/monitoringEngine.js';
import { rejectUntrustedOrigins } from './middleware/origin.js';
import healthRouter from './routes/health.js';
import { notFound, errorHandler } from './middleware/errors.js';

export function createApp({ clientOrigin = env.CLIENT_ORIGIN, monitoringEngine = defaultMonitoringEngine } = {}) {
  const app = express();
  app.locals.monitoringEngine = monitoringEngine;
  const allowedOrigins = Array.isArray(clientOrigin) ? clientOrigin : [clientOrigin];
  app.use(helmet());
  app.use(cors({ origin: allowedOrigins, credentials: true }));
  app.use(rejectUntrustedOrigins(allowedOrigins));
  if (env.NODE_ENV !== 'test') app.use(morgan((tokens, req, res) => `${tokens.method(req, res)} ${tokens.status(req, res)} ${tokens['response-time'](req, res)} ms`));
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());
  app.use('/api', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/monitors', monitorRouter);
  app.use('/api/incidents', incidentRouter);
  app.use('/api/analytics', analyticsRouter);
  if (env.NODE_ENV === 'production') {
    const clientDist = fileURLToPath(new URL('../../client/dist/', import.meta.url));
    const index = path.join(clientDist, 'index.html');
    if (!existsSync(index)) throw new Error('Production client build missing. Run npm run build first.');
    app.use(express.static(clientDist, { index: false }));
    app.use((req, res, next) => {
      if (req.method === 'GET' && req.path !== '/api' && !req.path.startsWith('/api/') && !path.extname(req.path) && req.accepts('html')) return res.sendFile(index);
      next();
    });
  }
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

export default createApp;
