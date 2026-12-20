import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const SESSION_COOKIE = 'pulse_session';
export const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/api',
};

export function setSession(res, userId) {
  const token = jwt.sign({}, env.JWT_SECRET, {
    algorithm: 'HS256', subject: userId, expiresIn: env.JWT_EXPIRY_SECONDS,
    issuer: 'pulse', audience: 'pulse-client',
  });
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: env.JWT_EXPIRY_SECONDS * 1000 });
}

export function verifySession(token) {
  const payload = jwt.verify(token, env.JWT_SECRET, {
    algorithms: ['HS256'], issuer: 'pulse', audience: 'pulse-client',
  });
  if (typeof payload !== 'object' || !Number.isInteger(payload.exp) || typeof payload.sub !== 'string') {
    throw new Error('Invalid session claims');
  }
  return payload.sub;
}
