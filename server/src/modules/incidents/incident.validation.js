import { z } from 'zod';

const integer = z.string().regex(/^\d+$/).transform(Number);
export const incidentIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid resource ID');
const paging = {
  page: integer.pipe(z.number().int().min(1).max(1000000)).optional().transform(value => value ?? 1),
  limit: integer.pipe(z.number().int().min(1).max(100)).optional().transform(value => value ?? 10),
  status: z.enum(['OPEN', 'RESOLVED']).optional(),
  sort: z.enum(['newest', 'oldest']).default('newest'),
};
export const incidentQuerySchema = z.strictObject({ ...paging, monitorId: incidentIdSchema.optional() });
export const monitorIncidentQuerySchema = z.strictObject(paging);
