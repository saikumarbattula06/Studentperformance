import { Role } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
import { clearAuthCookie, verifyToken } from '../lib/jwt';
import { prisma } from '../lib/prisma';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  tokenVersion: number;
  institutionId: string | null;
  departmentId: string | null;
  points: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = req.cookies?.[env.COOKIE_NAME];
    if (!token || typeof token !== 'string') {
      throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
    }

    let payload;
    try {
      payload = verifyToken(token);
    } catch {
      throw new AppError(401, 'Invalid or expired session', 'UNAUTHORIZED');
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        tokenVersion: true,
        institutionId: true,
        departmentId: true,
        points: true,
      },
    });

    if (!user) {
      clearAuthCookie(res);
      throw new AppError(401, 'User no longer exists', 'UNAUTHORIZED');
    }
    if ((payload.tokenVersion ?? 0) !== user.tokenVersion) {
      clearAuthCookie(res);
      throw new AppError(401, 'Session has been invalidated. Please sign in again.', 'SESSION_REVOKED');
    }
    if (!user.isActive) {
      clearAuthCookie(res);
      throw new AppError(403, 'Your account has been deactivated', 'ACCOUNT_DISABLED');
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'Authentication required', 'UNAUTHORIZED'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new AppError(403, 'You do not have permission to perform this action', 'FORBIDDEN'));
      return;
    }
    next();
  };
}
