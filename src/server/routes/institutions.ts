import bcrypt from 'bcryptjs';
import { Prisma, Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../lib/asyncHandler';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { parseCsvText } from '../lib/questionBank';
import { writeAuditLog } from '../lib/security';
import { requireAuth, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();
router.use(requireAuth, requireRole('ADMIN'));

// ============================================
// INSTITUTIONS
// ============================================

const institutionSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(20).toUpperCase(),
  domain: z.string().trim().max(120).optional().nullable(),
});

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const institutions = await prisma.institution.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: { select: { departments: true, users: true, courses: true, academicYears: true } },
      },
    });
    res.json({ institutions });
  })
);

router.post(
  '/',
  validateBody(institutionSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof institutionSchema>;
    const institution = await prisma.institution.create({
      data: { name: body.name, code: body.code, domain: body.domain || null },
    });
    await writeAuditLog({
      actorId: req.user!.id,
      institutionId: institution.id,
      action: 'INSTITUTION_CREATED',
      entityType: 'Institution',
      entityId: institution.id,
      metadata: { code: institution.code },
      ipAddress: req.ip,
    });
    res.status(201).json({ institution });
  })
);

// ============================================
// DEPARTMENTS
// ============================================

const deptSchema = z.object({
  institutionId: z.string().trim().optional().nullable(),
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(20).toUpperCase(),
  description: z.string().trim().max(500).default(''),
});

router.get(
  '/departments',
  asyncHandler(async (_req, res) => {
    const departments = await prisma.department.findMany({
      orderBy: { name: 'asc' },
      include: {
        institution: { select: { id: true, name: true, code: true } },
        _count: { select: { users: true, courses: true } },
      },
    });
    res.json({ departments });
  })
);

router.post(
  '/departments',
  validateBody(deptSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof deptSchema>;
    const department = await prisma.department.create({
      data: {
        institutionId: body.institutionId || null,
        name: body.name,
        code: body.code,
        description: body.description,
      },
    });
    await writeAuditLog({
      actorId: req.user!.id,
      institutionId: department.institutionId,
      action: 'DEPARTMENT_CREATED',
      entityType: 'Department',
      entityId: department.id,
      metadata: { code: department.code },
      ipAddress: req.ip,
    });
    res.status(201).json({ department });
  })
);

// ============================================
// ACADEMIC YEARS & SEMESTERS
// ============================================

const yearSchema = z.object({
  institutionId: z.string().trim().optional().nullable(),
  name: z.string().trim().min(3).max(60),
  startDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  endDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  isCurrent: z.boolean().optional().default(false),
});

router.get(
  '/academic-years',
  asyncHandler(async (_req, res) => {
    const years = await prisma.academicYear.findMany({
      orderBy: { startDate: 'desc' },
      include: {
        institution: { select: { id: true, name: true, code: true } },
        semesters: { orderBy: { termNumber: 'asc' } },
      },
    });
    res.json({ academicYears: years });
  })
);

router.post(
  '/academic-years',
  validateBody(yearSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof yearSchema>;
    const year = await prisma.academicYear.create({
      data: {
        institutionId: body.institutionId || null,
        name: body.name,
        startDate: new Date(body.startDate),
        endDate: new Date(body.endDate),
        isCurrent: body.isCurrent,
      },
    });
    res.status(201).json({ academicYear: year });
  })
);

const semesterSchema = z.object({
  academicYearId: z.string().trim().min(1),
  name: z.string().trim().min(2).max(60),
  termNumber: z.coerce.number().int().min(1).max(6).default(1),
  startDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  endDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  isCurrent: z.boolean().optional().default(false),
});

router.post(
  '/semesters',
  validateBody(semesterSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof semesterSchema>;
    const semester = await prisma.semester.create({
      data: {
        academicYearId: body.academicYearId,
        name: body.name,
        termNumber: body.termNumber,
        startDate: new Date(body.startDate),
        endDate: new Date(body.endDate),
        isCurrent: body.isCurrent,
      },
    });
    res.status(201).json({ semester });
  })
);

// ============================================
// BULK USER IMPORT (STUDENTS / INSTRUCTORS)
// ============================================

const bulkUsersSchema = z.object({
  csvText: z.string().min(5).max(500_000),
  defaultRole: z.enum(['STUDENT', 'INSTRUCTOR']).default('STUDENT'),
});

router.post(
  '/bulk-import-users',
  validateBody(bulkUsersSchema),
  asyncHandler(async (req, res) => {
    const { csvText, defaultRole } = req.body as z.infer<typeof bulkUsersSchema>;
    const rows = parseCsvText(csvText);
    if (rows.length < 2) throw new AppError(400, 'CSV must include header row and at least one user row.', 'EMPTY_CSV');

    const headers = rows[0].map((h) => h.trim().toLowerCase());
    const nameIdx = headers.indexOf('name');
    const emailIdx = headers.indexOf('email');
    const passwordIdx = headers.indexOf('password');
    const roleIdx = headers.indexOf('role');

    if (nameIdx === -1 || emailIdx === -1) {
      throw new AppError(400, 'CSV must contain "name" and "email" columns.', 'INVALID_HEADERS');
    }

    const created: string[] = [];
    const skipped: Array<{ row: number; email: string; reason: string }> = [];

    for (let i = 1; i < rows.length && i <= 200; i += 1) {
      const r = rows[i];
      const name = (r[nameIdx] ?? '').trim();
      const email = (r[emailIdx] ?? '').trim().toLowerCase();
      const rawPassword = passwordIdx >= 0 ? (r[passwordIdx] ?? '').trim() : '';
      const rawRole = roleIdx >= 0 ? (r[roleIdx] ?? '').trim().toUpperCase() : defaultRole;
      const role: Role = rawRole === 'INSTRUCTOR' ? 'INSTRUCTOR' : 'STUDENT';

      if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        skipped.push({ row: i + 1, email, reason: 'Invalid name or email' });
        continue;
      }
      const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
      if (existing) {
        skipped.push({ row: i + 1, email, reason: 'Email already exists' });
        continue;
      }

      const passwordToHash = rawPassword.length >= 6 ? rawPassword : 'ChangeMe@123';
      const passwordHash = await bcrypt.hash(passwordToHash, 10);
      await prisma.user.create({
        data: { name, email, passwordHash, role, isActive: true },
      });
      created.push(email);
    }

    await writeAuditLog({
      actorId: req.user!.id,
      action: 'BULK_USERS_IMPORTED',
      entityType: 'User',
      metadata: { createdCount: created.length, skippedCount: skipped.length, defaultRole },
      ipAddress: req.ip,
    });

    res.status(201).json({ createdCount: created.length, skippedCount: skipped.length, skipped });
  })
);

// ============================================
// AUDIT LOGS & SYSTEM SETTINGS
// ============================================

router.get(
  '/audit-logs',
  asyncHandler(async (req, res) => {
    const limit = Math.min(200, Math.max(1, Number.parseInt(String(req.query.limit ?? '50'), 10) || 50));
    const logs = await prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        actor: { select: { id: true, name: true, email: true, role: true } },
      },
    });
    res.json({ logs });
  })
);

router.get(
  '/settings',
  asyncHandler(async (_req, res) => {
    const settings = await prisma.systemSetting.findMany({ orderBy: { key: 'asc' } });
    res.json({ settings });
  })
);

const settingSchema = z.object({
  key: z.string().trim().min(2).max(80),
  value: z.unknown(),
  description: z.string().trim().max(300).optional().default(''),
});

router.put(
  '/settings',
  validateBody(settingSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof settingSchema>;
    const setting = await prisma.systemSetting.upsert({
      where: { key: body.key },
      update: {
        value: body.value as Prisma.InputJsonValue,
        description: body.description,
        updatedById: req.user!.id,
      },
      create: {
        key: body.key,
        value: body.value as Prisma.InputJsonValue,
        description: body.description,
        updatedById: req.user!.id,
      },
    });
    await writeAuditLog({
      actorId: req.user!.id,
      action: 'SYSTEM_SETTING_UPDATED',
      entityType: 'SystemSetting',
      entityId: setting.key,
      ipAddress: req.ip,
    });
    res.json({ setting });
  })
);

export default router;
