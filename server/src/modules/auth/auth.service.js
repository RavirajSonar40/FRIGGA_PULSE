import bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';
import { User } from './user.model.js';

const dummyHash = await bcrypt.hash(randomBytes(32).toString('hex'), env.BCRYPT_COST);

export function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt, updatedAt: user.updatedAt };
}

export async function registerUser({ name, email, password }) {
  if (await User.exists({ email })) return null;
  const passwordHash = await bcrypt.hash(password, env.BCRYPT_COST);
  try {
    return await User.create({ name, email, passwordHash });
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.email) return null;
    throw error;
  }
}

export async function verifyCredentials({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  const matches = await bcrypt.compare(password, user?.passwordHash ?? dummyHash);
  return user && matches ? user : null;
}
