import path from 'node:path';
import { Difficulty, Prisma } from '@prisma/client';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import { analyzeDocumentWithAi, generateMcqsWithAi } from '../lib/ai';
import { asyncHandler } from '../lib/asyncHandler';
import {
  chunkDocumentText,
  deleteUploadedFile,
  extractDocumentText,
  readUploadedFile,
  saveUploadedFile,
} from '../lib/documents';
import { AppError } from '../lib/errors';
import { notifyCourseStudents } from '../lib/notifications';
import { prisma } from '../lib/prisma';
import { normalizeText } from '../lib/questionBank';
import {
  ALLOWED_EXTENSIONS,
  type AllowedFileExt,
  computeSha256,
  MAX_UPLOAD_BYTES,
  verifyFileMagicBytes,
  writeAuditLog,
} from '../lib/security';
import { requireAuth, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
});

const uploadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  keyGenerator: (req) => req.user?.id || req.ip || 'anon',
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Upload rate limit reached (max 10 files/min). Please wait.' },
});

async function assertCanAccessCourse(courseId: string, user: NonNullable<Express.Request['user']>) {
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) throw new AppError(404, 'Course not found', 'NOT_FOUND');

  if (user.role === 'ADMIN') return course;
  if (user.role === 'INSTRUCTOR') {
    if (course.instructorId !== user.id) {
      throw new AppError(403, 'You do not have access to this course', 'FORBIDDEN');
    }
    return course;
  }

  const enrollment = await prisma.enrollment.findUnique({
    where: { studentId_courseId: { studentId: user.id, courseId } },
  });
  if (!enrollment) {
    throw new AppError(403, 'You are not enrolled in this course', 'FORBIDDEN');
  }
  return course;
}

// List documents accessible to the user (filtered by optional courseId / topicId)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const courseId = typeof req.query.courseId === 'string' ? req.query.courseId.trim() : '';
    const topicId = typeof req.query.topicId === 'string' ? req.query.topicId.trim() : '';

    if (courseId) {
      await assertCanAccessCourse(courseId, req.user!);
    }

    const where: Prisma.DocumentWhereInput = {};
    if (courseId) where.courseId = courseId;
    if (topicId) where.topicId = topicId;

    if (req.user!.role === 'INSTRUCTOR') {
      where.course = { instructorId: req.user!.id };
    } else if (req.user!.role === 'STUDENT') {
      where.course = { enrollments: { some: { studentId: req.user!.id } } };
      where.status = 'READY';
    }

    const documents = await prisma.document.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        courseId: true,
        topicId: true,
        originalName: true,
        mimeType: true,
        fileExt: true,
        sizeBytes: true,
        status: true,
        errorMessage: true,
        pageCount: true,
        summary: true,
        identifiedTopics: true,
        keyConcepts: true,
        createdAt: true,
        course: { select: { id: true, code: true, title: true } },
        topic: { select: { id: true, title: true } },
        uploadedBy: { select: { id: true, name: true } },
        _count: { select: { chunks: true, questions: true } },
      },
    });

    res.json({ documents });
  })
);

// Upload PDF, DOCX, PPTX, or TXT with strict magic-byte verification & extraction
router.post(
  '/upload',
  requireRole('INSTRUCTOR', 'ADMIN'),
  uploadLimiter,
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) throw new AppError(400, 'Please attach a file under field name "file".', 'FILE_REQUIRED');

    const courseId = typeof req.body.courseId === 'string' ? req.body.courseId.trim() : '';
    const topicId = typeof req.body.topicId === 'string' && req.body.topicId.trim() ? req.body.topicId.trim() : null;
    if (!courseId) throw new AppError(400, 'courseId is required', 'VALIDATION_ERROR');

    const course = await assertCanAccessCourse(courseId, req.user!);
    if (topicId) {
      const topic = await prisma.topic.findFirst({ where: { id: topicId, courseId: course.id } });
      if (!topic) throw new AppError(404, 'Topic not found in this course', 'NOT_FOUND');
    }

    const rawExt = path.extname(file.originalname).toLowerCase().replace(/^\./, '');
    if (!ALLOWED_EXTENSIONS.includes(rawExt as AllowedFileExt)) {
      throw new AppError(
        400,
        `Unsupported file extension ".${rawExt}". Allowed types: ${ALLOWED_EXTENSIONS.join(', ')}.`,
        'UNSUPPORTED_FILE_TYPE'
      );
    }
    const ext = rawExt as AllowedFileExt;

    if (!verifyFileMagicBytes(file.buffer, ext)) {
      throw new AppError(
        400,
        `File content does not match expected ${ext.toUpperCase()} binary signature (magic-byte check failed).`,
        'INVALID_FILE_SIGNATURE'
      );
    }

    const checksum = computeSha256(file.buffer);
    const { storageKey, storageProvider } = await saveUploadedFile(file.buffer, ext);

    let extractedText = '';
    let pageCount = 1;
    try {
      const extracted = await extractDocumentText(file.buffer, ext);
      extractedText = extracted.text;
      pageCount = extracted.pageCount;
    } catch (err) {
      const doc = await prisma.document.create({
        data: {
          courseId: course.id,
          topicId,
          uploadedById: req.user!.id,
          originalName: path.basename(file.originalname).slice(0, 200),
          mimeType: file.mimetype || 'application/octet-stream',
          fileExt: ext,
          sizeBytes: file.size,
          storageKey,
          storageProvider,
          checksum,
          status: 'FAILED',
          errorMessage: err instanceof Error ? err.message.slice(0, 400) : 'Text extraction failed',
        },
      });
      res.status(422).json({ error: 'Could not extract text from this file.', document: doc });
      return;
    }

    const intelligence = await analyzeDocumentWithAi(extractedText, file.originalname);
    const chunks = chunkDocumentText(extractedText, pageCount);

    const document = await prisma.$transaction(async (tx) => {
      const created = await tx.document.create({
        data: {
          courseId: course.id,
          topicId,
          uploadedById: req.user!.id,
          originalName: path.basename(file.originalname).slice(0, 200),
          mimeType: file.mimetype || 'application/octet-stream',
          fileExt: ext,
          sizeBytes: file.size,
          storageKey,
          storageProvider,
          checksum,
          status: 'READY',
          extractedText: extractedText.slice(0, 150_000),
          pageCount,
          summary: intelligence.summary,
          identifiedTopics: intelligence.identifiedTopics,
          keyConcepts: intelligence.keyConcepts,
        },
        include: {
          course: { select: { id: true, code: true, title: true } },
          topic: { select: { id: true, title: true } },
        },
      });

      if (chunks.length > 0) {
        await tx.documentChunk.createMany({
          data: chunks.map((ch) => ({
            documentId: created.id,
            courseId: course.id,
            chunkIndex: ch.chunkIndex,
            pageNumber: ch.pageNumber,
            content: ch.content,
            tokenCount: ch.tokenCount,
            keywords: ch.keywords,
            embedding: ch.embedding,
          })),
        });
      }

      return created;
    }, { maxWait: 10000, timeout: 30000 });

    await writeAuditLog({
      actorId: req.user!.id,
      institutionId: course.institutionId,
      action: 'DOCUMENT_UPLOADED',
      entityType: 'Document',
      entityId: document.id,
      metadata: { filename: document.originalName, fileExt: ext, sizeBytes: file.size, chunkCount: chunks.length },
      ipAddress: req.ip,
    });

    await notifyCourseStudents({
      courseId: course.id,
      type: 'NEW_MATERIAL',
      title: `New material in ${course.code}`,
      message: `"${document.originalName}" has been uploaded and summarized.`,
      link: `/student/courses/${course.id}`,
    });

    res.status(201).json({
      document: {
        ...document,
        intelligenceSource: intelligence.source,
        chunkCount: chunks.length,
      },
    });
  })
);

router.get(
  '/:documentId',
  asyncHandler(async (req, res) => {
    const doc = await prisma.document.findUnique({
      where: { id: req.params.documentId },
      include: {
        course: { select: { id: true, code: true, title: true, instructorId: true } },
        topic: { select: { id: true, title: true } },
        uploadedBy: { select: { id: true, name: true } },
        _count: { select: { chunks: true, questions: true } },
      },
    });
    if (!doc) throw new AppError(404, 'Document not found', 'NOT_FOUND');
    await assertCanAccessCourse(doc.courseId, req.user!);
    res.json({ document: doc });
  })
);

router.get(
  '/:documentId/download',
  asyncHandler(async (req, res) => {
    const doc = await prisma.document.findUnique({ where: { id: req.params.documentId } });
    if (!doc) throw new AppError(404, 'Document not found', 'NOT_FOUND');
    await assertCanAccessCourse(doc.courseId, req.user!);

    const buffer = await readUploadedFile(doc.storageKey);
    const safeName = doc.originalName.replace(/["\r\n]/g, '_');
    res.setHeader('Content-Type', doc.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  })
);

const genFromDocSchema = z.object({
  topicId: z.string().trim().min(1, 'Select a topic for generated questions'),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).default('MEDIUM'),
  count: z.coerce.number().int().min(1).max(10).default(3),
});

router.post(
  '/:documentId/generate-questions',
  requireRole('INSTRUCTOR', 'ADMIN'),
  validateBody(genFromDocSchema),
  asyncHandler(async (req, res) => {
    const doc = await prisma.document.findUnique({
      where: { id: req.params.documentId },
      include: { course: true },
    });
    if (!doc) throw new AppError(404, 'Document not found', 'NOT_FOUND');
    await assertCanAccessCourse(doc.courseId, req.user!);
    if (doc.status !== 'READY' || !doc.extractedText?.trim()) {
      throw new AppError(400, 'Document text is not ready for AI generation.', 'DOCUMENT_NOT_READY');
    }

    const body = req.body as z.infer<typeof genFromDocSchema>;
    const topic = await prisma.topic.findFirst({ where: { id: body.topicId, courseId: doc.courseId } });
    if (!topic) throw new AppError(404, 'Topic not found in this course', 'NOT_FOUND');

    const generated = await generateMcqsWithAi({
      courseTitle: doc.course.title,
      topicTitle: topic.title,
      topicDescription: topic.description,
      difficulty: body.difficulty as Difficulty,
      count: body.count,
      materialText: doc.extractedText.slice(0, 7000),
    });

    const saved = await prisma.$transaction(async (tx) => {
      const createdList = [];
      for (const q of generated) {
        const created = await tx.question.create({
          data: {
            topicId: topic.id,
            createdById: req.user!.id,
            sourceDocumentId: doc.id,
            prompt: q.prompt,
            normalizedPrompt: normalizeText(q.prompt),
            options: q.options,
            correctIndex: q.correctIndex,
            explanation: q.explanation || '',
            difficulty: q.difficulty || body.difficulty,
            source: 'AI',
            status: 'DRAFT',
            currentVersion: 1,
          },
        });
        await tx.questionVersion.create({
          data: {
            questionId: created.id,
            versionNumber: 1,
            prompt: created.prompt,
            options: created.options as Prisma.InputJsonValue,
            correctIndex: created.correctIndex,
            explanation: created.explanation,
            difficulty: created.difficulty,
            changedById: req.user!.id,
            changeNote: `AI-generated from document "${doc.originalName}"`,
          },
        });
        createdList.push(created);
      }
      return createdList;
    }, { maxWait: 10000, timeout: 30000 });

    res.status(201).json({
      count: saved.length,
      questions: saved,
      message: `Generated ${saved.length} DRAFT question(s) from "${doc.originalName}". Review before approving.`,
    });
  })
);

router.delete(
  '/:documentId',
  requireRole('INSTRUCTOR', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const doc = await prisma.document.findUnique({ where: { id: req.params.documentId } });
    if (!doc) throw new AppError(404, 'Document not found', 'NOT_FOUND');
    await assertCanAccessCourse(doc.courseId, req.user!);

    await prisma.document.delete({ where: { id: doc.id } });
    await deleteUploadedFile(doc.storageKey);
    res.json({ ok: true });
  })
);

export default router;
