import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { register, login, me, logout } from './auth.controller.js';
import { loginSchema, registerSchema, validateAuth } from './auth.validation.js';
import { authenticate } from '../../middleware/authenticate.js';

const router = Router();
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Try again later.' },
});

router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.post('/register', limiter, validateAuth(registerSchema), register);
router.post('/login', limiter, validateAuth(loginSchema), login);
router.get('/me', authenticate, me);
router.post('/logout', logout);

export default router;
