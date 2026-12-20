import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import * as controller from './monitor.controller.js';
import { createMonitorSchema, updateMonitorSchema, monitorQuerySchema, monitorIdSchema, validateMonitorInput } from './monitor.validation.js';

const router = Router();
const validateId = validateMonitorInput(monitorIdSchema, 'id');

router.use(authenticate);
router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.post('/', validateMonitorInput(createMonitorSchema, 'body'), controller.create);
router.get('/', validateMonitorInput(monitorQuerySchema, 'query'), controller.list);
router.get('/:id', validateId, controller.details);
router.patch('/:id', validateId, validateMonitorInput(updateMonitorSchema, 'body'), controller.update);
router.post('/:id/pause', validateId, controller.pause);
router.post('/:id/resume', validateId, controller.resume);
router.delete('/:id', validateId, controller.remove);

export default router;
