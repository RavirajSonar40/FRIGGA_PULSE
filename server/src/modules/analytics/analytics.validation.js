import { z } from 'zod';

export const analyticsQuerySchema = z.strictObject({
  range: z.enum(['1h', '24h', '7d', '30d']).default('24h'),
});
