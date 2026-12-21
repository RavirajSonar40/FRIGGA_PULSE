import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validateMonitorInput } from '../monitors/monitor.validation.js';
import { incidentIdSchema, incidentQuerySchema } from './incident.validation.js';
import * as controller from './incident.controller.js';

const router = Router();
router.use(authenticate);
router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.get('/', validateMonitorInput(incidentQuerySchema, 'query'), controller.list);
router.get('/:id', validateMonitorInput(incidentIdSchema, 'id'), controller.details);
export default router;
