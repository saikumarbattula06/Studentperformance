import { AttemptStatus } from '@prisma/client';
import { prisma } from './prisma';

/**
 * Grades an attempt transactionally on the server.
 * Safe to call multiple times (idempotent): if the attempt is already
 * SUBMITTED or EXPIRED, it simply returns the stored attempt without changing it.
 */
export async function finalizeAttempt(
  attemptId: string,
  requestedStatus: 'SUBMITTED' | 'EXPIRED' = 'SUBMITTED'
) {
  return prisma.$transaction(async (tx) => {
    const attempt = await tx.attempt.findUnique({
      where: { id: attemptId },
      include: {
        assessment: {
          include: {
            questions: {
              include: { question: true },
              orderBy: { orderIndex: 'asc' },
            },
          },
        },
        answers: true,
      },
    });

    if (!attempt) {
      return null;
    }

    // Idempotent guard: already finalized.
    if (attempt.status !== AttemptStatus.IN_PROGRESS) {
      return attempt;
    }

    const now = new Date();
    const isExpired = now.getTime() > attempt.expiresAt.getTime();
    const finalStatus: AttemptStatus =
      isExpired || requestedStatus === 'EXPIRED' ? AttemptStatus.EXPIRED : AttemptStatus.SUBMITTED;

    const answerMap = new Map(attempt.answers.map((a) => [a.questionId, a]));

    let score = 0;
    let totalMarks = 0;

    // Pure in-memory scoring first (zero DB writes before acquiring atomic lock).
    // Prefer immutable snapshot correctIndex when available so published exams never drift.
    for (const aq of attempt.assessment.questions) {
      totalMarks += aq.marks;
      const existing = answerMap.get(aq.questionId);
      const selected = existing?.selectedIndex;
      const expectedIndex = aq.snapshotCorrectIndex ?? aq.question.correctIndex;
      const isCorrect =
        typeof selected === 'number' && selected === expectedIndex;
      score += isCorrect ? aq.marks : 0;
    }

    const percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 10000) / 100 : 0;
    const passed = score >= attempt.assessment.passingMarks;

    // Atomic conditional update first prevents race conditions & redundant writes during double submits.
    const updatedCount = await tx.attempt.updateMany({
      where: { id: attempt.id, status: AttemptStatus.IN_PROGRESS },
      data: {
        status: finalStatus,
        submittedAt: isExpired ? attempt.expiresAt : now,
        score,
        totalMarks,
        percentage,
        passed,
      },
    });

    if (updatedCount.count === 0) {
      return tx.attempt.findUnique({
        where: { id: attempt.id },
        include: {
          assessment: {
            include: {
              questions: { include: { question: true }, orderBy: { orderIndex: 'asc' } },
            },
          },
          answers: true,
        },
      });
    }

    for (const aq of attempt.assessment.questions) {
      const existing = answerMap.get(aq.questionId);
      const selected = existing?.selectedIndex;
      const expectedIndex = aq.snapshotCorrectIndex ?? aq.question.correctIndex;
      const isCorrect =
        typeof selected === 'number' && selected === expectedIndex;
      const marksAwarded = isCorrect ? aq.marks : 0;

      await tx.answer.upsert({
        where: { attemptId_questionId: { attemptId: attempt.id, questionId: aq.questionId } },
        update: { isCorrect, marksAwarded },
        create: {
          attemptId: attempt.id,
          questionId: aq.questionId,
          selectedIndex: typeof selected === 'number' ? selected : null,
          isCorrect,
          marksAwarded,
        },
      });
    }

    return tx.attempt.findUnique({
      where: { id: attempt.id },
      include: {
        assessment: {
          include: {
            questions: { include: { question: true }, orderBy: { orderIndex: 'asc' } },
          },
        },
        answers: true,
      },
    });
  }, { maxWait: 10000, timeout: 20000 });
}

/**
 * Checks if an IN_PROGRESS attempt has passed its expiresAt timestamp
 * and finalizes it immediately on the current server request.
 */
export async function finalizeIfExpired(attemptId: string) {
  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: { id: true, status: true, expiresAt: true },
  });
  if (!attempt) return null;
  if (attempt.status === AttemptStatus.IN_PROGRESS && Date.now() > attempt.expiresAt.getTime()) {
    await finalizeAttempt(attempt.id, 'EXPIRED');
  }
  return attempt;
}
