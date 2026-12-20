import mongoose from 'mongoose';
import { User } from '../modules/auth/user.model.js';
import { SESSION_COOKIE, verifySession } from '../security/session.js';

export async function authenticate(req, res, next) {
  let userId;
  try {
    userId = verifySession(req.cookies[SESSION_COOKIE]);
    if (!mongoose.isObjectIdOrHexString(userId)) throw new Error('Invalid subject');
  } catch {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const user = await User.findById(userId);
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  req.user = user;
  next();
}
