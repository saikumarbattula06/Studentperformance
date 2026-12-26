import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../config/env';
import { asyncHandler } from '../lib/asyncHandler';
import { AppError } from '../lib/errors';
import { clearAuthCookie, setAuthCookie, signToken } from '../lib/jwt';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();

const signupSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
  expectedRole: z.enum(['ADMIN', 'INSTRUCTOR', 'STUDENT']).optional(),
});

const signupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many signup attempts. Please wait a few minutes and try again.' },
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait a few minutes and try again.' },
});

// Public signup always creates STUDENT accounts.
// Only an Admin can create INSTRUCTOR or ADMIN accounts via POST /api/admin/users.
router.post(
  '/signup',
  signupLimiter,
  validateBody(signupSchema),
  asyncHandler(async (req, res) => {
    const { name, email, password } = req.body as z.infer<typeof signupSchema>;

    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      throw new AppError(409, 'An account with this email already exists', 'EMAIL_TAKEN');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        role: 'STUDENT',
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        tokenVersion: true,
      },
    });

    const token = signToken({ userId: user.id, role: user.role, tokenVersion: user.tokenVersion });
    setAuthCookie(res, token);

    res.status(201).json({
      user: { id: user.id, name: user.name, email: user.email, role: user.role, isActive: user.isActive },
    });
  })
);

router.post(
  '/login',
  loginLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password, expectedRole } = req.body as z.infer<typeof loginSchema>;

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        passwordHash: true,
        role: true,
        isActive: true,
        tokenVersion: true,
      },
    });

    if (!user) {
      throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const passwordValid = await bcrypt.compare(password, user.passwordHash);
    if (!passwordValid) {
      throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }

    if (!user.isActive) {
      throw new AppError(403, 'Your account has been deactivated. Contact an administrator.', 'ACCOUNT_DISABLED');
    }

    if (expectedRole && user.role !== expectedRole) {
      const portalLabel =
        expectedRole === 'ADMIN'
          ? 'Admin'
          : expectedRole === 'INSTRUCTOR'
            ? 'Instructor'
            : 'Student';
      const correctPortal =
        user.role === 'ADMIN'
          ? '/admin/login'
          : user.role === 'INSTRUCTOR'
            ? '/instructor/login'
            : '/login';
      throw new AppError(
        403,
        `This account is not registered as an ${portalLabel}. Please sign in at ${correctPortal}.`,
        'ROLE_MISMATCH'
      );
    }

    const token = signToken({ userId: user.id, role: user.role, tokenVersion: user.tokenVersion });
    setAuthCookie(res, token);

    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
      },
    });
  })
);

const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(32, 'Invalid or missing reset token').max(200),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
});

const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many password reset requests. Please wait a few minutes and try again.' },
});

function hashResetToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

router.post(
  '/forgot-password',
  resetLimiter,
  validateBody(forgotPasswordSchema),
  asyncHandler(async (req, res) => {
    const { email } = req.body as z.infer<typeof forgotPasswordSchema>;
    const genericMessage = 'If an active account exists for that email, a password reset link has been generated.';

    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, isActive: true },
    });

    if (!user || !user.isActive) {
      res.json({ ok: true, message: genericMessage });
      return;
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashResetToken(rawToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await prisma.$transaction([
      prisma.passwordResetToken.deleteMany({
        where: { userId: user.id, usedAt: null },
      }),
      prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash, expiresAt },
      }),
    ]);

    const clientBase = env.CLIENT_URL.split(',')[0].trim().replace(/\/+$/, '');
    const resetUrl = `${clientBase}/reset-password?token=${rawToken}`;

    if (env.NODE_ENV === 'development') {
      console.log(`[DEV Password Reset] ${user.email}: ${resetUrl}`);
      res.json({
        ok: true,
        message: genericMessage,
        devResetUrl: resetUrl,
      });
      return;
    }

    // In production, deliver resetUrl via configured email/SMTP provider (never return it in the response).
    res.json({ ok: true, message: genericMessage });
  })
);

router.post(
  '/reset-password',
  resetLimiter,
  validateBody(resetPasswordSchema),
  asyncHandler(async (req, res) => {
    const { token, password } = req.body as z.infer<typeof resetPasswordSchema>;
    const tokenHash = hashResetToken(token);

    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, isActive: true } } },
    });

    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new AppError(400, 'Reset link is invalid or has expired. Please request a new one.', 'INVALID_RESET_TOKEN');
    }

    if (!record.user.isActive) {
      throw new AppError(403, 'Your account has been deactivated. Contact an administrator.', 'ACCOUNT_DISABLED');
    }

    const passwordHash = await bcrypt.hash(password, 10);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash, tokenVersion: { increment: 1 } },
      }),
      prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      prisma.passwordResetToken.deleteMany({
        where: { userId: record.userId, id: { not: record.id } },
      }),
    ]);

    clearAuthCookie(res);
    res.json({ ok: true, message: 'Password updated successfully. You can now sign in.' });
  })
);

router.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.post(
  '/logout-all',
  requireAuth,
  asyncHandler(async (req, res) => {
    await prisma.user.update({
      where: { id: req.user!.id },
      data: { tokenVersion: { increment: 1 } },
    });
    clearAuthCookie(res);
    res.json({ ok: true, message: 'All active sessions have been revoked.' });
  })
);

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

export default router;
