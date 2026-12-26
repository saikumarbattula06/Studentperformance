import { Router } from 'express';
import { z } from 'zod';
import { generateQuestionExplanation } from '../lib/ai';
import { asyncHandler } from '../lib/asyncHandler';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();
router.use(requireAuth, requireRole('INSTRUCTOR', 'ADMIN'));

async function assertCanManageQuestion(questionId: string, user: NonNullable<Express.Request['user']>) {
  const question = await prisma.question.findUnique({
    where: { id: questionId },
    include: {
      topic: { include: { course: true, materials: { select: { id: true, title: true } } } },
      aiExplanation: true,
    },
  });
  if (!question) throw new AppError(404, 'Question not found', 'NOT_FOUND');
  if (user.role === 'INSTRUCTOR' && question.topic.course.instructorId !== user.id) {
    throw new AppError(403, 'You do not have access to this question', 'FORBIDDEN');
  }
  return question;
}

// Queue of AI explanations across instructor's courses
router.get(
  '/explanations/list',
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : '';
    const explanations = await prisma.aIExplanation.findMany({
      where: {
        ...(status === 'DRAFT' || status === 'APPROVED' || status === 'REJECTED' ? { status } : {}),
        ...(req.user!.role === 'INSTRUCTOR'
          ? { question: { topic: { course: { instructorId: req.user!.id } } } }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        question: {
          select: {
            id: true,
            prompt: true,
            options: true,
            correctIndex: true,
            difficulty: true,
            status: true,
            topic: {
              select: {
                id: true,
                title: true,
                course: { select: { id: true, code: true, title: true } },
              },
            },
          },
        },
        approvedBy: { select: { id: true, name: true } },
      },
    });
    res.json({ explanations });
  })
);

router.get(
  '/:questionId/explanation',
  asyncHandler(async (req, res) => {
    const question = await assertCanManageQuestion(req.params.questionId, req.user!);
    res.json({ explanation: question.aiExplanation, materials: question.topic.materials });
  })
);

router.post(
  '/:questionId/explanation/generate',
  asyncHandler(async (req, res) => {
    const question = await assertCanManageQuestion(req.params.questionId, req.user!);
    const generated = await generateQuestionExplanation({
      prompt: question.prompt,
      options: question.options as string[],
      correctIndex: question.correctIndex,
      topicTitle: question.topic.title,
      existingExplanation: question.explanation,
    });

    const materialIds = question.topic.materials.map((m) => m.id);
    const explanation = await prisma.aIExplanation.upsert({
      where: { questionId: question.id },
      update: {
        correctExplanation: generated.correctExplanation,
        incorrectExplanation: generated.incorrectExplanation,
        concepts: generated.concepts,
        stepByStep: generated.stepByStep,
        materialIds,
        status: 'DRAFT',
        source: generated.source,
        approvedById: null,
        approvedAt: null,
      },
      create: {
        questionId: question.id,
        correctExplanation: generated.correctExplanation,
        incorrectExplanation: generated.incorrectExplanation,
        concepts: generated.concepts,
        stepByStep: generated.stepByStep,
        materialIds,
        status: 'DRAFT',
        source: generated.source,
        createdById: req.user!.id,
      },
    });

    res.status(201).json({
      explanation,
      message: 'AI explanation generated and saved as DRAFT pending instructor approval.',
    });
  })
);

const updateExplanationSchema = z.object({
  correctExplanation: z.string().trim().min(5).max(3000),
  incorrectExplanation: z.string().trim().max(3000).default(''),
  concepts: z.array(z.string().trim().min(1).max(100)).max(10).default([]),
  stepByStep: z.string().trim().max(3000).optional().default(''),
  materialIds: z.array(z.string().trim()).max(10).optional().default([]),
});

router.patch(
  '/:questionId/explanation',
  validateBody(updateExplanationSchema),
  asyncHandler(async (req, res) => {
    const question = await assertCanManageQuestion(req.params.questionId, req.user!);
    const body = req.body as z.infer<typeof updateExplanationSchema>;

    const explanation = await prisma.aIExplanation.upsert({
      where: { questionId: question.id },
      update: {
        correctExplanation: body.correctExplanation,
        incorrectExplanation: body.incorrectExplanation,
        concepts: body.concepts,
        stepByStep: body.stepByStep,
        materialIds: body.materialIds,
        status: 'DRAFT',
        source: 'MANUAL',
      },
      create: {
        questionId: question.id,
        correctExplanation: body.correctExplanation,
        incorrectExplanation: body.incorrectExplanation,
        concepts: body.concepts,
        stepByStep: body.stepByStep,
        materialIds: body.materialIds,
        status: 'DRAFT',
        source: 'MANUAL',
        createdById: req.user!.id,
      },
    });

    res.json({ explanation });
  })
);

const explanationStatusSchema = z.object({
  status: z.enum(['DRAFT', 'APPROVED', 'REJECTED']),
});

router.patch(
  '/:questionId/explanation/status',
  validateBody(explanationStatusSchema),
  asyncHandler(async (req, res) => {
    const question = await assertCanManageQuestion(req.params.questionId, req.user!);
    if (!question.aiExplanation) {
      throw new AppError(404, 'Generate or create an explanation first.', 'NOT_FOUND');
    }
    const { status } = req.body as z.infer<typeof explanationStatusSchema>;

    const explanation = await prisma.aIExplanation.update({
      where: { questionId: question.id },
      data: {
        status,
        approvedById: status === 'APPROVED' ? req.user!.id : null,
        approvedAt: status === 'APPROVED' ? new Date() : null,
      },
    });

    res.json({ explanation });
  })
);

export default router;
