import type { ZodType } from 'zod';
import { createAppError } from '../middleware/error.middleware';

export function getStringParam(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return '';
}

export function parseQuery<T>(schema: ZodType<T>, query: unknown): T {
  const result = schema.safeParse(query);
  if (!result.success) {
    const message = result.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join(', ');
    throw createAppError(message, 400, 'VALIDATION_ERROR');
  }
  return result.data;
}
