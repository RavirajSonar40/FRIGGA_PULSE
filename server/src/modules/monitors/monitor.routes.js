import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticate } from '../../middleware/authenticate.js';
import * as controller from './monitor.controller.js';
import { monitorHistory as incidentHistory } from '../incidents/incident.controller.js';
import { monitorIncidentQuerySchema } from '../incidents/incident.validation.js';
import { analyticsQuerySchema } from '../analytics/analytics.validation.js';
import * as analytics from '../analytics/analytics.controller.js';
import { createMonitorSchema, updateMonitorSchema, monitorQuerySchema, checkQuerySchema, monitorIdSchema, validateMonitorInput } from './monitor.validation.js';

const router = Router();
const validateId = validateMonitorInput(monitorIdSchema, 'id');
const manualLimiter = rateLimit({
  windowMs: 60000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false,
  keyGenerator: req => req.user.id,
  message: { error: 'Too many manual health checks. Try again later.' },
});

router.use(authenticate);
router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.post('/', validateMonitorInput(createMonitorSchema, 'body'), controller.create);
router.get('/', validateMonitorInput(monitorQuerySchema, 'query'), controller.list);
router.get('/:id', validateId, controller.details);
router.patch('/:id', validateId, validateMonitorInput(updateMonitorSchema, 'body'), controller.update);
router.post('/:id/pause', validateId, controller.pause);
router.post('/:id/resume', validateId, controller.resume);
router.post('/:id/check', validateId, manualLimiter, controller.check);
router.get('/:id/checks', validateId, validateMonitorInput(checkQuerySchema, 'query'), controller.history);
router.get('/:id/incidents', validateId, validateMonitorInput(monitorIncidentQuerySchema, 'query'), incidentHistory);
router.get('/:id/analytics', validateId, validateMonitorInput(analyticsQuerySchema, 'query'), analytics.monitor);
router.get('/:id/analytics/latency', validateId, validateMonitorInput(analyticsQuerySchema, 'query'), analytics.latency);
router.get('/:id/analytics/uptime', validateId, validateMonitorInput(analyticsQuerySchema, 'query'), analytics.uptime);
router.delete('/:id', validateId, controller.remove);

export default router;
