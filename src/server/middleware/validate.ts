import { NextFunction, Request, Response } from 'express';
import { ZodSchema } from 'zod';
import { AppError } from '../lib/errors';

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const field = firstIssue?.path?.join('.');
      const message = field ? `${field}: ${firstIssue.message}` : firstIssue?.message || 'Invalid input';
      next(new AppError(400, message, 'VALIDATION_ERROR', parsed.error.flatten().fieldErrors));
      return;
    }
    req.body = parsed.data;
    next();
  };
}

export function validateQuery<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const message = firstIssue?.message || 'Invalid query parameters';
      next(new AppError(400, message, 'VALIDATION_ERROR', parsed.error.flatten().fieldErrors));
      return;
    }
    req.query = parsed.data as Request['query'];
    next();
  };
}
