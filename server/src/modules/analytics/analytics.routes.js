import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validateMonitorInput } from '../monitors/monitor.validation.js';
import { analyticsQuerySchema } from './analytics.validation.js';
import * as controller from './analytics.controller.js';

const router = Router();
router.use(authenticate);
router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.get('/overview', validateMonitorInput(analyticsQuerySchema, 'query'), controller.overview);
export default router;
