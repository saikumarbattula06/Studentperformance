import { Prisma, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { getAdminDashboard } from '../lib/analytics';
import { asyncHandler } from '../lib/asyncHandler';
import { deleteUploadedFile } from '../lib/documents';
import { AppError } from '../lib/errors';
import { generateReportPdfBuffer } from '../lib/pdf';
import { prisma } from '../lib/prisma';
import { buildCsv, generateReport, reportQuerySchema, sanitizeCsvFilename } from '../lib/reports';
import { writeAuditLog } from '../lib/security';
import { requireAuth, requireRole } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';

const router = Router();
router.use(requireAuth, requireRole('ADMIN'));

router.get(
  '/dashboard',
  asyncHandler(async (_req, res) => {
    const dashboard = await getAdminDashboard();
    res.json(dashboard);
  })
);

// ============================================
// USERS
// ============================================

const createUserSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  email: z.string().trim().email('Enter a valid email').toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
  role: z.enum(['ADMIN', 'INSTRUCTOR', 'STUDENT']),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().toLowerCase().optional(),
  role: z.enum(['ADMIN', 'INSTRUCTOR', 'STUDENT']).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(6).max(100).optional(),
});

router.get(
  '/users',
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const role = typeof req.query.role === 'string' ? req.query.role.toUpperCase() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.toLowerCase() : '';

    const where: Prisma.UserWhereInput = {};
    if (role === 'ADMIN' || role === 'INSTRUCTOR' || role === 'STUDENT') {
      where.role = role as Role;
    }
    if (status === 'active') where.isActive = true;
    if (status === 'inactive') where.isActive = false;
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    const users = await prisma.user.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        _count: {
          select: {
            taughtCourses: true,
            enrollments: true,
          },
        },
      },
    });

    res.json({ users });
  })
);

router.post(
  '/users',
  validateBody(createUserSchema),
  asyncHandler(async (req, res) => {
    const { name, email, password, role } = req.body as z.infer<typeof createUserSchema>;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new AppError(409, 'A user with this email already exists', 'EMAIL_TAKEN');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { name, email, passwordHash, role, isActive: true },
      select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true },
    });

    res.status(201).json({ user });
  })
);

router.patch(
  '/users/:id',
  validateBody(updateUserSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const body = req.body as z.infer<typeof updateUserSchema>;

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) {
      throw new AppError(404, 'User not found', 'NOT_FOUND');
    }

    if (id === req.user!.id && body.isActive === false) {
      throw new AppError(400, 'You cannot deactivate your own admin account', 'SELF_DEACTIVATE');
    }
    if (id === req.user!.id && body.role && body.role !== 'ADMIN') {
      throw new AppError(400, 'You cannot remove the admin role from your own account', 'SELF_DEMOTE');
    }

    if (body.email && body.email !== target.email) {
      const taken = await prisma.user.findUnique({ where: { email: body.email } });
      if (taken) throw new AppError(409, 'Email is already in use', 'EMAIL_TAKEN');
    }

    const data: Prisma.UserUpdateInput = {};
    if (body.name !== undefined) data.name = body.name;
    if (body.email !== undefined) data.email = body.email;
    if (body.role !== undefined) data.role = body.role;
    if (body.isActive !== undefined) data.isActive = body.isActive;
    if (body.password) data.passwordHash = await bcrypt.hash(body.password, 10);

    const user = await prisma.user.update({
      where: { id },
      data,
      select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true },
    });

    res.json({ user });
  })
);

// ============================================
// COURSES
// ============================================

const createCourseSchema = z.object({
  code: z.string().trim().min(2, 'Course code is required').max(30).toUpperCase(),
  title: z.string().trim().min(3, 'Course title must be at least 3 characters').max(150),
  description: z.string().trim().max(1000).default(''),
  instructorId: z.string().trim().nullable().optional(),
});

const updateCourseSchema = z.object({
  code: z.string().trim().min(2).max(30).toUpperCase().optional(),
  title: z.string().trim().min(3).max(150).optional(),
  description: z.string().trim().max(1000).optional(),
  instructorId: z.string().trim().nullable().optional(),
  isActive: z.boolean().optional(),
});

const enrollSchema = z.object({
  studentId: z.string().trim().min(1, 'Select a student to enroll'),
});

async function validateInstructorId(instructorId: string | null | undefined) {
  if (!instructorId) return;
  const instructor = await prisma.user.findUnique({ where: { id: instructorId } });
  if (!instructor || instructor.role !== 'INSTRUCTOR') {
    throw new AppError(400, 'Selected user is not a valid instructor', 'INVALID_INSTRUCTOR');
  }
  if (!instructor.isActive) {
    throw new AppError(400, 'Cannot assign a deactivated instructor to a course', 'INACTIVE_INSTRUCTOR');
  }
}

router.get(
  '/courses',
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.toLowerCase() : '';
    const instructorId = typeof req.query.instructorId === 'string' ? req.query.instructorId.trim() : '';

    const where: Prisma.CourseWhereInput = {};
    if (status === 'active') where.isActive = true;
    if (status === 'inactive') where.isActive = false;
    if (instructorId) where.instructorId = instructorId === 'unassigned' ? null : instructorId;
    if (search) {
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    const courses = await prisma.course.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      include: {
        instructor: { select: { id: true, name: true, email: true, isActive: true } },
        _count: {
          select: {
            enrollments: true,
            topics: true,
            assessments: true,
          },
        },
      },
    });

    res.json({ courses });
  })
);

router.post(
  '/courses',
  validateBody(createCourseSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof createCourseSchema>;
    const normalizedInstructorId = body.instructorId || null;
    await validateInstructorId(normalizedInstructorId);

    const existing = await prisma.course.findUnique({ where: { code: body.code } });
    if (existing) {
      throw new AppError(409, 'Course code already exists', 'CODE_TAKEN');
    }

    const course = await prisma.course.create({
      data: {
        code: body.code,
        title: body.title,
        description: body.description,
        instructorId: normalizedInstructorId,
        isActive: true,
      },
      include: {
        instructor: { select: { id: true, name: true, email: true, isActive: true } },
        _count: { select: { enrollments: true, topics: true, assessments: true } },
      },
    });

    res.status(201).json({ course });
  })
);

router.patch(
  '/courses/:id',
  validateBody(updateCourseSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const body = req.body as z.infer<typeof updateCourseSchema>;

    const existing = await prisma.course.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Course not found', 'NOT_FOUND');

    if (body.code && body.code !== existing.code) {
      const taken = await prisma.course.findUnique({ where: { code: body.code } });
      if (taken) throw new AppError(409, 'Course code already exists', 'CODE_TAKEN');
    }

    const data: Prisma.CourseUpdateInput = {};
    if (body.code !== undefined) data.code = body.code;
    if (body.title !== undefined) data.title = body.title;
    if (body.description !== undefined) data.description = body.description;
    if (body.isActive !== undefined) data.isActive = body.isActive;
    if (body.instructorId !== undefined) {
      const normalized = body.instructorId || null;
      if (normalized !== existing.instructorId) {
        await validateInstructorId(normalized);
      }
      data.instructor = normalized ? { connect: { id: normalized } } : { disconnect: true };
    }

    const course = await prisma.course.update({
      where: { id },
      data,
      include: {
        instructor: { select: { id: true, name: true, email: true, isActive: true } },
        _count: { select: { enrollments: true, topics: true, assessments: true } },
      },
    });

    res.json({ course });
  })
);

router.delete(
  '/courses/:id',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const existing = await prisma.course.findUnique({
      where: { id },
      include: {
        documents: { select: { storageKey: true } },
        _count: {
          select: {
            enrollments: true,
            topics: true,
            assessments: true,
          },
        },
      },
    });
    if (!existing) throw new AppError(404, 'Course not found', 'NOT_FOUND');

    // Clear AssessmentQuestion links first because questionId uses onDelete: Restrict.
    await prisma.$transaction(async (tx) => {
      await tx.assessmentQuestion.deleteMany({
        where: {
          OR: [
            { assessment: { courseId: id } },
            { question: { topic: { courseId: id } } },
          ],
        },
      });
      await tx.course.delete({ where: { id } });
    }, { maxWait: 10000, timeout: 30000 });

    // Best-effort cleanup of uploaded files for this course.
    for (const doc of existing.documents) {
      await deleteUploadedFile(doc.storageKey);
    }

    await writeAuditLog({
      actorId: req.user!.id,
      institutionId: existing.institutionId,
      action: 'COURSE_DELETED',
      entityType: 'Course',
      entityId: existing.id,
      metadata: {
        code: existing.code,
        title: existing.title,
        enrollmentsCount: existing._count.enrollments,
        topicsCount: existing._count.topics,
        assessmentsCount: existing._count.assessments,
      },
      ipAddress: req.ip,
    });

    res.json({
      ok: true,
      deletedCourse: { id: existing.id, code: existing.code, title: existing.title },
    });
  })
);

router.get(
  '/courses/:id/enrollments',
  asyncHandler(async (req, res) => {
    const course = await prisma.course.findUnique({
      where: { id: req.params.id },
      select: { id: true, code: true, title: true },
    });
    if (!course) throw new AppError(404, 'Course not found', 'NOT_FOUND');

    const enrollments = await prisma.enrollment.findMany({
      where: { courseId: course.id },
      orderBy: { enrolledAt: 'desc' },
      include: {
        student: { select: { id: true, name: true, email: true, isActive: true } },
      },
    });

    res.json({ course, enrollments });
  })
);

router.post(
  '/courses/:id/enrollments',
  validateBody(enrollSchema),
  asyncHandler(async (req, res) => {
    const course = await prisma.course.findUnique({ where: { id: req.params.id } });
    if (!course) throw new AppError(404, 'Course not found', 'NOT_FOUND');

    const { studentId } = req.body as z.infer<typeof enrollSchema>;
    const student = await prisma.user.findUnique({ where: { id: studentId } });
    if (!student || student.role !== 'STUDENT') {
      throw new AppError(400, 'Selected user is not a student', 'INVALID_STUDENT');
    }
    if (!student.isActive) {
      throw new AppError(400, 'Cannot enroll a deactivated student', 'INACTIVE_STUDENT');
    }

    const existingEnrollment = await prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId, courseId: course.id } },
      select: { id: true },
    });
    if (existingEnrollment) {
      throw new AppError(409, 'Student is already enrolled in this course', 'ALREADY_ENROLLED');
    }

    const enrollment = await prisma.enrollment.create({
      data: { studentId, courseId: course.id },
      include: {
        student: { select: { id: true, name: true, email: true, isActive: true } },
      },
    });

    res.status(201).json({ enrollment });
  })
);

router.delete(
  '/courses/:id/enrollments/:studentId',
  asyncHandler(async (req, res) => {
    const { id: courseId, studentId } = req.params;
    const deleted = await prisma.enrollment.deleteMany({
      where: { courseId, studentId },
    });
    if (deleted.count === 0) {
      throw new AppError(404, 'Enrollment not found', 'NOT_FOUND');
    }
    res.json({ ok: true });
  })
);

// ============================================
// REPORTS
// ============================================

router.get(
  '/reports',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const filters = req.query as unknown as z.infer<typeof reportQuerySchema>;
    const report = await generateReport({ filters });
    res.json(report);
  })
);

router.get(
  '/reports/export',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const filters = req.query as unknown as z.infer<typeof reportQuerySchema>;
    const report = await generateReport({ filters });
    const csv = buildCsv(report.columns, report.rows);
    const filename = sanitizeCsvFilename('admin-report', report.type);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(`\uFEFF${csv}`);
  })
);

router.get(
  '/reports/export-pdf',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const filters = req.query as unknown as z.infer<typeof reportQuerySchema>;
    const report = await generateReport({ filters });
    const pdf = await generateReportPdfBuffer(report);
    const filename = sanitizeCsvFilename('admin-report', report.type).replace(/\.csv$/, '.pdf');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(pdf);
  })
);

export default router;
