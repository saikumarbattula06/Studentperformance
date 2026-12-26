import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { env } from './config/env';
import { prisma } from './lib/prisma';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import authRoutes from './routes/auth';
import adminRoutes from './routes/admin';
import aiAssistantRoutes from './routes/aiAssistant';
import analyticsRoutes from './routes/analytics';
import documentsRoutes from './routes/documents';
import explanationsRoutes from './routes/explanations';
import gamificationRoutes from './routes/gamification';
import institutionsRoutes from './routes/institutions';
import instructorRoutes from './routes/instructor';
import notificationsRoutes from './routes/notifications';
import practiceRoutes from './routes/practice';
import questionBankRoutes from './routes/questionBank';
import studentRoutes from './routes/student';
import studyPlansRoutes from './routes/studyPlans';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: env.CLIENT_URL.split(',').map((o) => o.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  const globalLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down.' },
  });
  app.use('/api', globalLimiter);

  app.get('/api/docs/openapi.json', (_req, res) => {
    res.json({
      openapi: '3.0.3',
      info: {
        title: 'EduIntelligence AI API',
        version: '2.0.0',
        description:
          'Enterprise AI-powered Learning Management System & Student Performance Analytics Platform API.',
      },
      servers: [{ url: '/api' }],
      paths: {
        '/health': { get: { summary: 'Database & service health check' } },
        '/auth/login': { post: { summary: 'Authenticate with email/password and optional expectedRole' } },
        '/auth/signup': { post: { summary: 'Create a STUDENT account' } },
        '/auth/logout-all': { post: { summary: 'Revoke all JWT sessions via tokenVersion' } },
        '/admin/reports': { get: { summary: 'Admin JSON reports (courses, students, assessments, topics)' } },
        '/admin/reports/export': { get: { summary: 'Admin CSV report download (formula-safe)' } },
        '/admin/reports/export-pdf': { get: { summary: 'Admin PDF report download' } },
        '/institutions': { get: { summary: 'List institutions' }, post: { summary: 'Create institution' } },
        '/institutions/departments': { get: { summary: 'List departments' }, post: { summary: 'Create department' } },
        '/institutions/academic-years': { get: { summary: 'List academic years & semesters' } },
        '/institutions/bulk-import-users': { post: { summary: 'Bulk CSV import students/instructors' } },
        '/institutions/audit-logs': { get: { summary: 'Audit log stream' } },
        '/question-bank/questions': { get: { summary: 'Paginated question bank' }, post: { summary: 'Create versioned question' } },
        '/question-bank/tags': { get: { summary: 'List course tags' }, post: { summary: 'Create tag' } },
        '/question-bank/check-duplicates': { post: { summary: 'Exact + similarity duplicate check' } },
        '/question-bank/reuse': { post: { summary: 'Bulk reuse approved questions with immutable snapshots' } },
        '/question-bank/random-select': { post: { summary: 'Random selection by difficulty distribution' } },
        '/question-bank/import/validate': { post: { summary: 'Validate bulk CSV rows' } },
        '/question-bank/import/commit': { post: { summary: 'Re-validate and commit CSV import' } },
        '/question-bank/analytics': { get: { summary: 'Question bank analytics' } },
        '/documents/upload': { post: { summary: 'Upload PDF/DOCX/PPTX/TXT with magic-byte verification & extraction' } },
        '/documents/{documentId}/generate-questions': { post: { summary: 'Generate DRAFT MCQs from document' } },
        '/questions/{questionId}/explanation/generate': { post: { summary: 'Generate DRAFT AI answer explanation' } },
        '/questions/{questionId}/explanation/status': { patch: { summary: 'Approve/reject AI explanation' } },
        '/practice/sessions': { post: { summary: 'Start adaptive practice session' } },
        '/practice/sessions/{sessionId}/answer': { post: { summary: 'Submit practice answer & adapt difficulty' } },
        '/study-plans/generate': { post: { summary: 'Generate PII-free personalized study plan' } },
        '/analytics/at-risk': { get: { summary: 'Explainable at-risk student indicators' } },
        '/analytics/course-comparison': { get: { summary: 'Course comparison metrics' } },
        '/notifications': { get: { summary: 'List user notifications & unread count' } },
        '/notifications/announcements': { get: { summary: 'List announcements' }, post: { summary: 'Post announcement' } },
        '/achievements/me': { get: { summary: 'Student points, streak, badges, certificates' } },
        '/achievements/leaderboard': { get: { summary: 'Privacy-safe course/global leaderboard' } },
        '/achievements/certificates/courses/{courseId}': { post: { summary: 'Issue course completion certificate' } },
        '/ai-assistant/ask': { post: { summary: 'Course-scoped RAG AI learning assistant' } },
        '/ai-assistant/exam-paper': { post: { summary: 'Generate structured draft exam paper(s)' } },
      },
    });
  });

  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        status: 'ok',
        database: 'connected',
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        status: 'error',
        database: 'disconnected',
        timestamp: new Date().toISOString(),
      });
    }
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/institutions', institutionsRoutes);
  app.use('/api/instructor', instructorRoutes);
  app.use('/api/question-bank', questionBankRoutes);
  app.use('/api/documents', documentsRoutes);
  app.use('/api/questions', explanationsRoutes);
  app.use('/api/practice', practiceRoutes);
  app.use('/api/study-plans', studyPlansRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/achievements', gamificationRoutes);
  app.use('/api/ai-assistant', aiAssistantRoutes);
  app.use('/api/student', studentRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
