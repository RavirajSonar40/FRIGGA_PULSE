import { registerUser, verifyCredentials, publicUser } from './auth.service.js';
import { SESSION_COOKIE, cookieOptions, setSession } from '../../security/session.js';

export async function register(req, res) {
  const user = await registerUser(req.validatedBody);
  if (!user) return res.status(409).json({ error: 'Email is already registered' });
  setSession(res, user.id);
  res.status(201).json({ user: publicUser(user) });
}

export async function login(req, res) {
  const user = await verifyCredentials(req.validatedBody);
  if (!user) return res.status(401).json({ error: 'Invalid email or password' });
  setSession(res, user.id);
  res.json({ user: publicUser(user) });
}

export function me(req, res) {
  res.json({ user: publicUser(req.user) });
}

export function logout(req, res) {
  res.clearCookie(SESSION_COOKIE, cookieOptions);
  res.json({ message: 'Logged out' });
}
