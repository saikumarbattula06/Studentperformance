import { Difficulty, Prisma, QuestionStatus } from '@prisma/client';
import { prisma } from './prisma';

export const DEFAULT_SIMILARITY_THRESHOLD = 0.72;

/**
 * Normalizes question prompts and tag names for duplicate detection:
 * lowercases, removes punctuation, collapses whitespace.
 */
export function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getBigrams(text: string): Map<string, number> {
  const map = new Map<string, number>();
  const compact = text.replace(/\s+/g, ' ');
  if (compact.length < 2) {
    if (compact.length === 1) map.set(compact, 1);
    return map;
  }
  for (let i = 0; i < compact.length - 1; i += 1) {
    const bg = compact.slice(i, i + 2);
    map.set(bg, (map.get(bg) ?? 0) + 1);
  }
  return map;
}

function diceBigramSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const bgA = getBigrams(a);
  const bgB = getBigrams(b);
  let totalA = 0;
  let totalB = 0;
  let overlap = 0;
  for (const count of bgA.values()) totalA += count;
  for (const count of bgB.values()) totalB += count;
  for (const [bg, countA] of bgA.entries()) {
    const countB = bgB.get(bg) ?? 0;
    if (countB > 0) overlap += Math.min(countA, countB);
  }
  return totalA + totalB > 0 ? (2 * overlap) / (totalA + totalB) : 0;
}

function tokenJaccardSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const setA = new Set(a.split(' ').filter((w) => w.length > 1));
  const setB = new Set(b.split(' ').filter((w) => w.length > 1));
  if (setA.size === 0 && setB.size === 0) return 0;
  let intersection = 0;
  for (const w of setA) {
    if (setB.has(w)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

/**
 * Returns a normalized similarity score between 0 and 1.
 * Blends character bigram Dice (catches typos/inflections) and word Jaccard (catches word reordering).
 */
export function computePromptSimilarity(rawA: string, rawB: string): number {
  const a = normalizeText(rawA);
  const b = normalizeText(rawB);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const dice = diceBigramSimilarity(a, b);
  const jaccard = tokenJaccardSimilarity(a, b);
  return Math.round((Math.max(dice, jaccard) * 0.65 + Math.min(dice, jaccard) * 0.35) * 1000) / 1000;
}

export interface DuplicateMatch {
  id: string;
  prompt: string;
  topicId: string;
  topicTitle: string;
  courseId: string;
  courseCode: string;
  status: QuestionStatus;
  difficulty: Difficulty;
  similarity: number;
  matchType: 'EXACT' | 'SIMILAR';
}

export async function findDuplicateQuestions(params: {
  prompt: string;
  instructorId: string;
  courseId?: string;
  excludeQuestionId?: string;
  threshold?: number;
}): Promise<DuplicateMatch[]> {
  const normalizedInput = normalizeText(params.prompt);
  if (!normalizedInput) return [];

  const threshold = Math.min(Math.max(params.threshold ?? DEFAULT_SIMILARITY_THRESHOLD, 0.3), 1);

  const candidates = await prisma.question.findMany({
    where: {
      topic: {
        course: {
          instructorId: params.instructorId,
          ...(params.courseId ? { id: params.courseId } : {}),
        },
      },
      ...(params.excludeQuestionId ? { id: { not: params.excludeQuestionId } } : {}),
    },
    select: {
      id: true,
      prompt: true,
      normalizedPrompt: true,
      status: true,
      difficulty: true,
      topic: {
        select: {
          id: true,
          title: true,
          course: { select: { id: true, code: true } },
        },
      },
    },
    take: 1000,
  });

  const matches: DuplicateMatch[] = [];
  for (const c of candidates) {
    const candidateNorm = c.normalizedPrompt || normalizeText(c.prompt);
    const isExact = candidateNorm === normalizedInput;
    const similarity = isExact ? 1 : computePromptSimilarity(normalizedInput, candidateNorm);
    if (isExact || similarity >= threshold) {
      matches.push({
        id: c.id,
        prompt: c.prompt,
        topicId: c.topic.id,
        topicTitle: c.topic.title,
        courseId: c.topic.course.id,
        courseCode: c.topic.course.code,
        status: c.status,
        difficulty: c.difficulty,
        similarity,
        matchType: isExact ? 'EXACT' : 'SIMILAR',
      });
    }
  }

  return matches.sort((a, b) => b.similarity - a.similarity || a.prompt.localeCompare(b.prompt));
}

/**
 * Zero-dependency RFC-4180 CSV parser supporting BOM, CRLF/LF, quoted fields, and escaped quotes.
 */
export function parseCsvText(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export interface BulkCsvRowInput {
  rowNumber: number;
  questionText: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctIndex: string | number;
  explanation?: string;
  difficulty?: string;
  topic: string;
  tags?: string;
}

export interface ValidatedBulkRow {
  rowNumber: number;
  questionText: string;
  options: [string, string, string, string];
  correctIndex: number | null;
  explanation: string;
  difficulty: Difficulty;
  topic: string;
  resolvedTopicId: string | null;
  tags: string[];
  errors: string[];
  isValid: boolean;
  duplicates: Array<{
    source: 'DATABASE' | 'FILE';
    matchType: 'EXACT' | 'SIMILAR';
    similarity: number;
    prompt: string;
    questionId?: string;
    rowNumber?: number;
  }>;
}

export const EXPECTED_CSV_HEADERS = [
  'questionText',
  'optionA',
  'optionB',
  'optionC',
  'optionD',
  'correctIndex',
  'explanation',
  'difficulty',
  'topic',
  'tags',
] as const;

export function parseCsvRowsToObjects(csvText: string): {
  headers: string[];
  rows: BulkCsvRowInput[];
  headerError: string | null;
} {
  const matrix = parseCsvText(csvText);
  if (matrix.length === 0) {
    return { headers: [], rows: [], headerError: 'CSV file is empty.' };
  }

  const rawHeaders = matrix[0].map((h) => h.trim());
  const lowerMap = new Map<string, number>();
  rawHeaders.forEach((h, idx) => lowerMap.set(h.toLowerCase(), idx));

  const required = ['questiontext', 'optiona', 'optionb', 'optionc', 'optiond', 'correctindex', 'topic'];
  const missing = required.filter((col) => !lowerMap.has(col));
  if (missing.length > 0) {
    return {
      headers: rawHeaders,
      rows: [],
      headerError: `Missing required CSV column(s): ${missing.join(', ')}`,
    };
  }

  const get = (row: string[], key: string) => {
    const idx = lowerMap.get(key.toLowerCase());
    return idx === undefined ? '' : (row[idx] ?? '').trim();
  };

  const rows: BulkCsvRowInput[] = matrix.slice(1).map((row, i) => ({
    rowNumber: i + 2,
    questionText: get(row, 'questionText'),
    optionA: get(row, 'optionA'),
    optionB: get(row, 'optionB'),
    optionC: get(row, 'optionC'),
    optionD: get(row, 'optionD'),
    correctIndex: get(row, 'correctIndex'),
    explanation: get(row, 'explanation'),
    difficulty: get(row, 'difficulty') || 'MEDIUM',
    topic: get(row, 'topic'),
    tags: get(row, 'tags'),
  }));

  return { headers: rawHeaders, rows, headerError: null };
}

export async function validateBulkQuestionRows(params: {
  courseId: string;
  rows: BulkCsvRowInput[];
  threshold?: number;
}): Promise<{
  summary: { total: number; valid: number; invalid: number; duplicates: number };
  rows: ValidatedBulkRow[];
}> {
  const threshold = Math.min(Math.max(params.threshold ?? DEFAULT_SIMILARITY_THRESHOLD, 0.3), 1);

  const [topics, existingQuestions] = await Promise.all([
    prisma.topic.findMany({
      where: { courseId: params.courseId },
      select: { id: true, title: true },
    }),
    prisma.question.findMany({
      where: { topic: { courseId: params.courseId } },
      select: { id: true, prompt: true, normalizedPrompt: true },
    }),
  ]);

  const topicByNorm = new Map<string, { id: string; title: string }>();
  for (const t of topics) {
    topicByNorm.set(normalizeText(t.title), t);
  }

  const seenInFile: Array<{ rowNumber: number; prompt: string; norm: string }> = [];
  const validated: ValidatedBulkRow[] = [];

  for (const row of params.rows) {
    const errors: string[] = [];
    const prompt = (row.questionText ?? '').trim();
    const opts: [string, string, string, string] = [
      (row.optionA ?? '').trim(),
      (row.optionB ?? '').trim(),
      (row.optionC ?? '').trim(),
      (row.optionD ?? '').trim(),
    ];
    const explanation = (row.explanation ?? '').trim();
    const topicText = (row.topic ?? '').trim();
    const rawDiff = String(row.difficulty ?? 'MEDIUM').trim().toUpperCase();
    const rawCorrect = String(row.correctIndex ?? '').trim();

    if (prompt.length < 5) errors.push('questionText must be at least 5 characters');
    if (prompt.length > 1000) errors.push('questionText must be <= 1000 characters');

    const emptyOptLabels: string[] = [];
    (['A', 'B', 'C', 'D'] as const).forEach((lbl, idx) => {
      if (!opts[idx]) emptyOptLabels.push(`option${lbl}`);
      else if (opts[idx].length > 400) errors.push(`option${lbl} exceeds 400 characters`);
    });
    if (emptyOptLabels.length > 0) errors.push(`Missing ${emptyOptLabels.join(', ')}`);

    if (emptyOptLabels.length === 0) {
      const uniqueLower = new Set(opts.map((o) => o.toLowerCase()));
      if (uniqueLower.size !== 4) errors.push('All 4 options must be distinct');
    }

    let correctIndex: number | null = null;
    if (/^[0-3]$/.test(rawCorrect)) {
      correctIndex = Number(rawCorrect);
    } else if (/^[A-Da-d]$/.test(rawCorrect)) {
      correctIndex = rawCorrect.toUpperCase().charCodeAt(0) - 65;
    } else {
      errors.push('correctIndex must be 0, 1, 2, or 3');
    }

    let difficulty: Difficulty = 'MEDIUM';
    if (rawDiff === 'EASY' || rawDiff === 'MEDIUM' || rawDiff === 'HARD') {
      difficulty = rawDiff;
    } else {
      errors.push('difficulty must be EASY, MEDIUM, or HARD');
    }

    if (explanation.length > 1000) errors.push('explanation exceeds 1000 characters');

    const resolvedTopic = topicText ? topicByNorm.get(normalizeText(topicText)) ?? null : null;
    if (!topicText) {
      errors.push('topic is required');
    } else if (!resolvedTopic) {
      errors.push(`Topic "${topicText}" does not exist in this course`);
    }

    const tags = (row.tags ?? '')
      .split(/[;|]/)
      .map((t) => t.trim())
      .filter(Boolean)
      .filter((t, idx, arr) => arr.findIndex((x) => normalizeText(x) === normalizeText(t)) === idx)
      .slice(0, 10);

    const duplicates: ValidatedBulkRow['duplicates'] = [];
    const normPrompt = normalizeText(prompt);

    if (normPrompt.length >= 5) {
      for (const eq of existingQuestions) {
        const eqNorm = eq.normalizedPrompt || normalizeText(eq.prompt);
        const exact = eqNorm === normPrompt;
        const sim = exact ? 1 : computePromptSimilarity(normPrompt, eqNorm);
        if (exact || sim >= threshold) {
          duplicates.push({
            source: 'DATABASE',
            matchType: exact ? 'EXACT' : 'SIMILAR',
            similarity: sim,
            prompt: eq.prompt,
            questionId: eq.id,
          });
        }
      }

      for (const prev of seenInFile) {
        const exact = prev.norm === normPrompt;
        const sim = exact ? 1 : computePromptSimilarity(normPrompt, prev.norm);
        if (exact || sim >= threshold) {
          duplicates.push({
            source: 'FILE',
            matchType: exact ? 'EXACT' : 'SIMILAR',
            similarity: sim,
            prompt: prev.prompt,
            rowNumber: prev.rowNumber,
          });
        }
      }

      seenInFile.push({ rowNumber: row.rowNumber, prompt, norm: normPrompt });
    }

    duplicates.sort((a, b) => b.similarity - a.similarity);

    validated.push({
      rowNumber: row.rowNumber,
      questionText: prompt,
      options: opts,
      correctIndex,
      explanation,
      difficulty,
      topic: topicText,
      resolvedTopicId: resolvedTopic?.id ?? null,
      tags,
      errors,
      isValid: errors.length === 0,
      duplicates: duplicates.slice(0, 5),
    });
  }

  const valid = validated.filter((r) => r.isValid).length;
  const duplicates = validated.filter((r) => r.duplicates.length > 0).length;

  return {
    summary: {
      total: validated.length,
      valid,
      invalid: validated.length - valid,
      duplicates,
    },
    rows: validated,
  };
}

/**
 * Ensures a question has an active QuestionVersion snapshot inside a transaction.
 */
export async function ensureLatestVersionTx(
  tx: Prisma.TransactionClient,
  questionId: string,
  actorId: string
) {
  const q = await tx.question.findUnique({
    where: { id: questionId },
    include: {
      versions: {
        orderBy: { versionNumber: 'desc' },
        take: 1,
      },
    },
  });
  if (!q) return null;
  if (q.versions[0]) return q.versions[0];

  return tx.questionVersion.create({
    data: {
      questionId: q.id,
      versionNumber: q.currentVersion || 1,
      prompt: q.prompt,
      options: q.options as Prisma.InputJsonValue,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      difficulty: q.difficulty,
      changedById: actorId,
      changeNote: 'Initial version snapshot',
    },
  });
}

/**
 * Attaches an APPROVED question to a draft assessment, stores an immutable snapshot,
 * records QuestionUsage, and keeps Question.usageCount synchronized.
 */
export async function attachQuestionWithSnapshotTx(
  tx: Prisma.TransactionClient,
  params: {
    assessmentId: string;
    courseId: string;
    questionId: string;
    marks: number;
    orderIndex: number;
    actorId: string;
  }
) {
  const version = await ensureLatestVersionTx(tx, params.questionId, params.actorId);
  if (!version) return null;

  const link = await tx.assessmentQuestion.create({
    data: {
      assessmentId: params.assessmentId,
      questionId: params.questionId,
      questionVersionId: version.id,
      snapshotPrompt: version.prompt,
      snapshotOptions: version.options as Prisma.InputJsonValue,
      snapshotCorrectIndex: version.correctIndex,
      snapshotExplanation: version.explanation,
      snapshotDifficulty: version.difficulty,
      marks: params.marks,
      orderIndex: params.orderIndex,
    },
  });

  await tx.questionUsage.upsert({
    where: {
      questionId_assessmentId: {
        questionId: params.questionId,
        assessmentId: params.assessmentId,
      },
    },
    update: { usedById: params.actorId, usedAt: new Date() },
    create: {
      questionId: params.questionId,
      assessmentId: params.assessmentId,
      courseId: params.courseId,
      usedById: params.actorId,
    },
  });

  const usageCount = await tx.questionUsage.count({
    where: { questionId: params.questionId },
  });
  await tx.question.update({
    where: { id: params.questionId },
    data: { usageCount },
  });

  return link;
}

/**
 * Removes a question from a draft assessment and reconciles QuestionUsage + usageCount.
 */
export async function detachQuestionFromAssessmentTx(
  tx: Prisma.TransactionClient,
  params: { assessmentId: string; questionId: string }
) {
  const deleted = await tx.assessmentQuestion.deleteMany({
    where: { assessmentId: params.assessmentId, questionId: params.questionId },
  });
  if (deleted.count === 0) return 0;

  await tx.questionUsage.deleteMany({
    where: { assessmentId: params.assessmentId, questionId: params.questionId },
  });

  const usageCount = await tx.questionUsage.count({
    where: { questionId: params.questionId },
  });
  await tx.question.update({
    where: { id: params.questionId },
    data: { usageCount },
  });

  return deleted.count;
}

/**
 * Locks immutable version snapshots on every AssessmentQuestion in an assessment at publish time.
 */
export async function lockAssessmentSnapshotsTx(
  tx: Prisma.TransactionClient,
  assessmentId: string,
  actorId: string
) {
  const links = await tx.assessmentQuestion.findMany({
    where: { assessmentId },
    include: { question: true, assessment: { select: { courseId: true } } },
  });

  for (const link of links) {
    if (!link.questionVersionId || link.snapshotPrompt === null || link.snapshotOptions === null) {
      const version = await ensureLatestVersionTx(tx, link.questionId, actorId);
      if (version) {
        await tx.assessmentQuestion.update({
          where: { id: link.id },
          data: {
            questionVersionId: version.id,
            snapshotPrompt: version.prompt,
            snapshotOptions: version.options as Prisma.InputJsonValue,
            snapshotCorrectIndex: version.correctIndex,
            snapshotExplanation: version.explanation,
            snapshotDifficulty: version.difficulty,
          },
        });
      }
    }

    await tx.questionUsage.upsert({
      where: {
        questionId_assessmentId: {
          questionId: link.questionId,
          assessmentId,
        },
      },
      update: {},
      create: {
        questionId: link.questionId,
        assessmentId,
        courseId: link.assessment.courseId,
        usedById: actorId,
      },
    });
  }
}

/**
 * Fisher-Yates unbiased shuffle.
 */
export function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Idempotent backfill for pre-Phase-1 questions, versions, usage records, and snapshots.
 */
export async function backfillQuestionBankMetadata() {
  const questions = await prisma.question.findMany({
    include: {
      versions: { select: { id: true, versionNumber: true }, orderBy: { versionNumber: 'desc' }, take: 1 },
      assessmentQuestions: {
        include: { assessment: { select: { id: true, courseId: true } } },
      },
    },
  });

  for (const q of questions) {
    const norm = normalizeText(q.prompt);
    const usageCount = q.assessmentQuestions.length;

    let versionId = q.versions[0]?.id ?? null;
    if (!versionId) {
      const createdV = await prisma.questionVersion.create({
        data: {
          questionId: q.id,
          versionNumber: q.currentVersion || 1,
          prompt: q.prompt,
          options: q.options as Prisma.InputJsonValue,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          difficulty: q.difficulty,
          changedById: q.createdById,
          changeNote: 'Initial version backfill',
        },
        select: { id: true },
      });
      versionId = createdV.id;
    }

    await prisma.question.update({
      where: { id: q.id },
      data: {
        normalizedPrompt: norm,
        usageCount,
      },
    });

    for (const aq of q.assessmentQuestions) {
      await prisma.questionUsage.upsert({
        where: {
          questionId_assessmentId: { questionId: q.id, assessmentId: aq.assessmentId },
        },
        update: {},
        create: {
          questionId: q.id,
          assessmentId: aq.assessmentId,
          courseId: aq.assessment.courseId,
          usedById: q.createdById,
        },
      });

      if (!aq.snapshotPrompt || !aq.questionVersionId) {
        await prisma.assessmentQuestion.update({
          where: { id: aq.id },
          data: {
            questionVersionId: versionId,
            snapshotPrompt: q.prompt,
            snapshotOptions: q.options as Prisma.InputJsonValue,
            snapshotCorrectIndex: q.correctIndex,
            snapshotExplanation: q.explanation,
            snapshotDifficulty: q.difficulty,
          },
        });
      }
    }
  }
}
