import { z } from 'zod';

const email = z.string().trim().toLowerCase().pipe(z.email());
const password = z.string().min(8, 'Password must have at least 8 characters')
  .refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Password must not exceed 72 UTF-8 bytes');

export const registerSchema = z.object({ name: z.string().trim().min(2).max(80), email, password });
export const loginSchema = z.object({ email, password });

export function validateAuth(schema) {
  return (req, res, next) => {
    if (!req.is('application/json')) return res.status(415).json({ error: 'Content-Type must be application/json' });
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const fields = Object.fromEntries(result.error.issues.map(issue => [issue.path[0], issue.message]));
      return res.status(400).json({ error: 'Invalid request data', fields });
    }
    req.validatedBody = result.data;
    next();
  };
}
