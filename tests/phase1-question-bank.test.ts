import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/server/app';
import { finalizeAttempt } from '../src/server/lib/grading';
import { prisma } from '../src/server/lib/prisma';
import {
  computePromptSimilarity,
  normalizeText,
  parseCsvText,
} from '../src/server/lib/questionBank';

const prefix = 'qbtest';
const pass = 'Password123!';

let server: http.Server;
let baseUrl: string;
let inst1Cookie = '';
let inst2Cookie = '';
let studentCookie = '';

let inst1Id = '';
let studentId = '';
let course1Id = '';
let course2Id = '';
let topic1Id = '';
let topic2Id = '';
let draftAssessmentId = '';

let tag1Id = '';
let tag2Id = '';
let unusedTagId = '';
let q1Id = '';
let q2Id = '';
let qEasyId = '';
let qDraftId = '';
let v1Id = '';

async function loginAs(email: string) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: pass }),
  });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  return (res.headers.get('set-cookie') || '').split(';')[0];
}

before(async () => {
  await prisma.course.deleteMany({ where: { code: { startsWith: 'QBTEST' } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });

  const hash = await bcrypt.hash(pass, 10);
  const inst1 = await prisma.user.create({
    data: { name: 'QB Inst One', email: `${prefix}-i1@example.com`, passwordHash: hash, role: 'INSTRUCTOR' },
  });
  inst1Id = inst1.id;
  const inst2 = await prisma.user.create({
    data: { name: 'QB Inst Two', email: `${prefix}-i2@example.com`, passwordHash: hash, role: 'INSTRUCTOR' },
  });
  const student = await prisma.user.create({
    data: { name: 'QB Student', email: `${prefix}-s1@example.com`, passwordHash: hash, role: 'STUDENT' },
  });
  studentId = student.id;

  const c1 = await prisma.course.create({
    data: { code: 'QBTEST1', title: 'QB Course One', instructorId: inst1.id },
  });
  const c2 = await prisma.course.create({
    data: { code: 'QBTEST2', title: 'QB Course Two', instructorId: inst2.id },
  });
  course1Id = c1.id;
  course2Id = c2.id;

  await prisma.enrollment.create({ data: { courseId: c1.id, studentId: student.id } });

  const t1 = await prisma.topic.create({ data: { courseId: c1.id, title: 'Data Structures' } });
  const t2 = await prisma.topic.create({ data: { courseId: c1.id, title: 'Algorithms' } });
  topic1Id = t1.id;
  topic2Id = t2.id;

  const ass = await prisma.assessment.create({
    data: {
      courseId: c1.id,
      title: 'QB Draft Exam',
      durationMinutes: 30,
      passingMarks: 1,
      isPublished: false,
      resultsReleased: false,
    },
  });
  draftAssessmentId = ass.id;

  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  inst1Cookie = await loginAs(`${prefix}-i1@example.com`);
  inst2Cookie = await loginAs(`${prefix}-i2@example.com`);
  studentCookie = await loginAs(`${prefix}-s1@example.com`);
});

after(async () => {
  await prisma.course.deleteMany({ where: { code: { startsWith: 'QBTEST' } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
});

describe('Phase 1: Advanced Question Bank', () => {
  it('Pure helpers normalize text, compute similarity, and parse RFC-4180 CSV', () => {
    assert.equal(normalizeText('  What is, Big-O?!  '), 'what is big o');
    assert.equal(computePromptSimilarity('What is Big-O?', 'what is big o!'), 1);
    assert.ok(
      computePromptSimilarity(
        'What is the time complexity of binary search?',
        'What is the worst time complexity of binary search?'
      ) >= 0.72
    );
    const parsed = parseCsvText('\uFEFFa,b\r\n"hello, ""world""",123\n');
    assert.deepEqual(parsed, [
      ['a', 'b'],
      ['hello, "world"', '123'],
    ]);
  });

  it('Students and foreign instructors are blocked from /api/question-bank endpoints', async () => {
    const sRes = await fetch(`${baseUrl}/api/question-bank/questions`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(sRes.status, 403);

    const fRes = await fetch(`${baseUrl}/api/question-bank/questions?courseId=${course1Id}`, {
      headers: { Cookie: inst2Cookie },
    });
    assert.equal(fRes.status, 403);

    const fAnalytics = await fetch(`${baseUrl}/api/question-bank/analytics?courseId=${course1Id}`, {
      headers: { Cookie: inst2Cookie },
    });
    assert.equal(fAnalytics.status, 403);
  });

  it('Tag CRUD enforces uniqueness per course and blocks deleting assigned tags', async () => {
    const t1 = await fetch(`${baseUrl}/api/question-bank/tags`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({ courseId: course1Id, name: 'Big-O', color: 'indigo' }),
    });
    assert.equal(t1.status, 201);
    tag1Id = ((await t1.json()) as { tag: { id: string } }).tag.id;

    // Duplicate normalized tag rejected with 409
    const dup = await fetch(`${baseUrl}/api/question-bank/tags`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({ courseId: course1Id, name: '  big o  ', color: 'blue' }),
    });
    assert.equal(dup.status, 409);

    const t2 = await fetch(`${baseUrl}/api/question-bank/tags`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({ courseId: course1Id, name: 'Sorting', color: 'emerald' }),
    });
    assert.equal(t2.status, 201);
    tag2Id = ((await t2.json()) as { tag: { id: string } }).tag.id;

    const t3 = await fetch(`${baseUrl}/api/question-bank/tags`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({ courseId: course1Id, name: 'TempTag', color: 'slate' }),
    });
    assert.equal(t3.status, 201);
    unusedTagId = ((await t3.json()) as { tag: { id: string } }).tag.id;

    // Unused tag deletes cleanly
    const delUnused = await fetch(`${baseUrl}/api/question-bank/tags/${unusedTagId}`, {
      method: 'DELETE',
      headers: { Cookie: inst1Cookie },
    });
    assert.equal(delUnused.status, 200);

    // Cross-instructor cannot create tag in course1
    const crossTag = await fetch(`${baseUrl}/api/question-bank/tags`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst2Cookie },
      body: JSON.stringify({ courseId: course1Id, name: 'Sneaky', color: 'rose' }),
    });
    assert.equal(crossTag.status, 403);
  });

  it('Question CRUD creates versions, supports multi-tag filter, edit, and version restore', async () => {
    const createRes = await fetch(`${baseUrl}/api/question-bank/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({
        topicId: topic1Id,
        prompt: 'What is the time complexity of binary search on a sorted array?',
        options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
        correctIndex: 1,
        explanation: 'Halves search interval each step.',
        difficulty: 'MEDIUM',
        status: 'APPROVED',
        tagIds: [tag1Id, tag2Id],
        changeNote: 'Initial v1',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { question: { id: string; currentVersion: number; tags: unknown[] } };
    q1Id = created.question.id;
    assert.equal(created.question.currentVersion, 1);
    assert.equal(created.question.tags.length, 2);

    // Tag1 is now in use â€” cannot be deleted
    const delUsed = await fetch(`${baseUrl}/api/question-bank/tags/${tag1Id}`, {
      method: 'DELETE',
      headers: { Cookie: inst1Cookie },
    });
    assert.equal(delUsed.status, 409);

    // Fetch v1 ID
    const vRes1 = await fetch(`${baseUrl}/api/question-bank/questions/${q1Id}/versions`, {
      headers: { Cookie: inst1Cookie },
    });
    const vBody1 = (await vRes1.json()) as { versions: Array<{ id: string; versionNumber: number }> };
    assert.equal(vBody1.versions.length, 1);
    v1Id = vBody1.versions[0].id;

    // Edit creates v2
    const patchRes = await fetch(`${baseUrl}/api/question-bank/questions/${q1Id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({
        prompt: 'What is the worst-case time complexity of binary search?',
        options: ['O(1)', 'O(log n)', 'O(n)', 'O(n^2)'],
        correctIndex: 1,
        explanation: 'Revised explanation v2.',
        difficulty: 'HARD',
        status: 'APPROVED',
        tagIds: [tag1Id, tag2Id],
        changeNote: 'Updated difficulty to HARD',
      }),
    });
    assert.equal(patchRes.status, 200);
    const patched = (await patchRes.json()) as { question: { currentVersion: number; difficulty: string } };
    assert.equal(patched.question.currentVersion, 2);
    assert.equal(patched.question.difficulty, 'HARD');

    // Restore v1 as v3
    const restoreRes = await fetch(`${baseUrl}/api/question-bank/questions/${q1Id}/versions/${v1Id}/restore`, {
      method: 'POST',
      headers: { Cookie: inst1Cookie },
    });
    assert.equal(restoreRes.status, 200);
    const restored = (await restoreRes.json()) as { question: { currentVersion: number; difficulty: string } };
    assert.equal(restored.question.currentVersion, 3);
    assert.equal(restored.question.difficulty, 'MEDIUM');

    // Multi-tag filter matches q1
    const filterRes = await fetch(
      `${baseUrl}/api/question-bank/questions?courseId=${course1Id}&tagIds=${tag1Id},${tag2Id}`,
      { headers: { Cookie: inst1Cookie } }
    );
    assert.equal(filterRes.status, 200);
    const filtered = (await filterRes.json()) as { questions: Array<{ id: string }> };
    assert.deepEqual(filtered.questions.map((q) => q.id), [q1Id]);
  });

  it('Duplicate detection flags exact and similar questions and warns before saving', async () => {
    const dupCheck = await fetch(`${baseUrl}/api/question-bank/check-duplicates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({
        prompt: 'What is the time complexity of binary search on a sorted array?!',
        courseId: course1Id,
        threshold: 0.7,
      }),
    });
    assert.equal(dupCheck.status, 200);
    const dupBody = (await dupCheck.json()) as { hasExact: boolean; matches: Array<{ id: string; matchType: string }> };
    assert.equal(dupBody.hasExact, true);
    assert.equal(dupBody.matches[0].id, q1Id);

    // Creating duplicate without ignoreDuplicates returns 409 DUPLICATE_WARNING
    const blocked = await fetch(`${baseUrl}/api/question-bank/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({
        topicId: topic1Id,
        prompt: 'What is the time complexity of binary search on a sorted array?',
        options: ['A', 'B', 'C', 'D'],
        correctIndex: 1,
        difficulty: 'MEDIUM',
        status: 'APPROVED',
      }),
    });
    assert.equal(blocked.status, 409);
    const blockedBody = (await blocked.json()) as { code: string };
    assert.equal(blockedBody.code, 'DUPLICATE_WARNING');

    // Create distinct EASY approved question + DRAFT question
    const cEasy = await fetch(`${baseUrl}/api/question-bank/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({
        topicId: topic2Id,
        prompt: 'Which data structure follows the FIFO principle?',
        options: ['Stack', 'Queue', 'Tree', 'Graph'],
        correctIndex: 1,
        explanation: 'First In First Out.',
        difficulty: 'EASY',
        status: 'APPROVED',
        tagIds: [tag2Id],
      }),
    });
    assert.equal(cEasy.status, 201);
    qEasyId = ((await cEasy.json()) as { question: { id: string } }).question.id;

    const cDraft = await fetch(`${baseUrl}/api/question-bank/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({
        topicId: topic2Id,
        prompt: 'Draft question about hash collisions and chaining?',
        options: ['Opt 1', 'Opt 2', 'Opt 3', 'Opt 4'],
        correctIndex: 0,
        difficulty: 'HARD',
        status: 'DRAFT',
      }),
    });
    assert.equal(cDraft.status, 201);
    qDraftId = ((await cDraft.json()) as { question: { id: string } }).question.id;
  });

  it('Bulk CSV import validates, rejects invalid server-side, imports valid rows, and exports safely', async () => {
    const badCsv = [
      'questionText,optionA,optionB,optionC,optionD,correctIndex,explanation,difficulty,topic,tags',
      'What is a stack LIFO structure?,LIFO,FIFO,Random,None,0,Last In First Out,EASY,Data Structures,Stacks',
      'Bad,One,One,Two,Three,9,Oops,EXTREME,UnknownTopic,TagX',
    ].join('\n');

    const valRes = await fetch(`${baseUrl}/api/question-bank/import/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({ courseId: course1Id, csvText: badCsv }),
    });
    assert.equal(valRes.status, 200);
    const valBody = (await valRes.json()) as { summary: { total: number; valid: number; invalid: number } };
    assert.equal(valBody.summary.total, 2);
    assert.equal(valBody.summary.valid, 1);
    assert.equal(valBody.summary.invalid, 1);

    // Commit refuses invalid rows on the server
    const badCommit = await fetch(`${baseUrl}/api/question-bank/import/commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({
        courseId: course1Id,
        rows: [
          {
            rowNumber: 2,
            questionText: 'Bad',
            optionA: 'A',
            optionB: 'A',
            optionC: 'B',
            optionD: 'C',
            correctIndex: '9',
            difficulty: 'HARD',
            topic: 'NoSuchTopic',
          },
        ],
      }),
    });
    assert.equal(badCommit.status, 400);

    // Commit valid row with formula-like text to test CSV export sanitization
    const goodCommit = await fetch(`${baseUrl}/api/question-bank/import/commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({
        courseId: course1Id,
        status: 'APPROVED',
        rows: [
          {
            rowNumber: 2,
            questionText: '=SUM(1,2) Heap property in a min-heap means parent is?',
            optionA: 'Smaller than children',
            optionB: 'Larger than children',
            optionC: 'Equal to root',
            optionD: 'Leaf only',
            correctIndex: '0',
            explanation: 'Min-heap invariant.',
            difficulty: 'HARD',
            topic: 'Data Structures',
            tags: 'Heaps; Exam-Ready',
          },
        ],
      }),
    });
    assert.equal(goodCommit.status, 201);
    const goodBody = (await goodCommit.json()) as { importedCount: number; questionIds: string[] };
    assert.equal(goodBody.importedCount, 1);
    q2Id = goodBody.questionIds[0];

    const expRes = await fetch(`${baseUrl}/api/question-bank/export?courseId=${course1Id}`, {
      headers: { Cookie: inst1Cookie },
    });
    assert.equal(expRes.status, 200);
    assert.match(expRes.headers.get('content-type') || '', /^text\/csv/i);
    assert.equal(expRes.headers.get('x-content-type-options'), 'nosniff');
    const csvOut = await expRes.text();
    assert.ok(csvOut.includes("'=SUM(1,2) Heap property"));
  });

  it('Random selection respects difficulty distribution and reports shortfall cleanly', async () => {
    const shortRes = await fetch(`${baseUrl}/api/question-bank/random-select`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({
        courseId: course1Id,
        difficultyDistribution: { EASY: 5, MEDIUM: 0, HARD: 0 },
      }),
    });
    assert.equal(shortRes.status, 400);
    const shortBody = (await shortRes.json()) as { code: string };
    assert.equal(shortBody.code, 'INSUFFICIENT_QUESTIONS');

    const okRes = await fetch(`${baseUrl}/api/question-bank/random-select`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({
        courseId: course1Id,
        difficultyDistribution: { EASY: 1, MEDIUM: 1, HARD: 1 },
      }),
    });
    assert.equal(okRes.status, 200);
    const okBody = (await okRes.json()) as { count: number; questions: Array<{ id: string }> };
    assert.equal(okBody.count, 3);
    assert.equal(new Set(okBody.questions.map((q) => q.id)).size, 3);
  });

  it('Reuse blocks draft questions, tracks usage, preserves immutable published snapshots, and supports cloning', async () => {
    // Draft question blocked
    const draftReuse = await fetch(`${baseUrl}/api/question-bank/reuse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({ assessmentId: draftAssessmentId, questionIds: [qDraftId], marks: 1 }),
    });
    assert.equal(draftReuse.status, 400);

    // Cross-course instructor blocked
    const crossReuse = await fetch(`${baseUrl}/api/question-bank/reuse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst2Cookie },
      body: JSON.stringify({ assessmentId: draftAssessmentId, questionIds: [q1Id], marks: 1 }),
    });
    assert.equal(crossReuse.status, 403);

    // Reuse approved questions twice â€” second time skips duplicate inside same assessment
    const r1 = await fetch(`${baseUrl}/api/question-bank/reuse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({ assessmentId: draftAssessmentId, questionIds: [q1Id, qEasyId, q2Id], marks: 2 }),
    });
    assert.equal(r1.status, 201);
    const r1b = (await r1.json()) as { addedCount: number };
    assert.equal(r1b.addedCount, 3);

    const r2 = await fetch(`${baseUrl}/api/question-bank/reuse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({ assessmentId: draftAssessmentId, questionIds: [q1Id], marks: 2 }),
    });
    assert.equal(r2.status, 201);
    const r2b = (await r2.json()) as { addedCount: number; skippedDuplicates: number };
    assert.equal(r2b.addedCount, 0);
    assert.equal(r2b.skippedDuplicates, 1);

    // Publish assessment â€” snapshots are locked
    const pub = await fetch(`${baseUrl}/api/instructor/assessments/${draftAssessmentId}/publish`, {
      method: 'POST',
      headers: { Cookie: inst1Cookie },
    });
    assert.equal(pub.status, 200);

    const aqRow = await prisma.assessmentQuestion.findFirst({
      where: { assessmentId: draftAssessmentId, questionId: q1Id },
    });
    assert.ok(aqRow?.questionVersionId);
    assert.equal(aqRow?.snapshotCorrectIndex, 1);
    assert.ok(aqRow?.snapshotPrompt?.includes('binary search'));

    // Direct API edit of locked question returns 409 QUESTION_LOCKED
    const lockedEdit = await fetch(`${baseUrl}/api/question-bank/questions/${q1Id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({
        prompt: 'Attempted overwrite?',
        options: ['A', 'B', 'C', 'D'],
        correctIndex: 0,
        difficulty: 'EASY',
      }),
    });
    assert.equal(lockedEdit.status, 409);

    // Even if underlying Question table changed directly, grading uses the immutable snapshot!
    await prisma.question.update({
      where: { id: q1Id },
      data: { correctIndex: 3, prompt: 'Tampered prompt' },
    });

    const att = await prisma.attempt.create({
      data: {
        assessmentId: draftAssessmentId,
        studentId,
        status: 'IN_PROGRESS',
        startedAt: new Date(),
        expiresAt: new Date(Date.now() + 20 * 60_000),
      },
    });
    await prisma.answer.create({
      data: { attemptId: att.id, questionId: q1Id, selectedIndex: 1 },
    });
    const graded = await finalizeAttempt(att.id, 'SUBMITTED');
    assert.equal(graded?.score, 2); // Graded against snapshotCorrectIndex=1, NOT tampered 3!

    // Restore DB row back to clean state
    await prisma.question.update({
      where: { id: q1Id },
      data: { correctIndex: 1, prompt: aqRow!.snapshotPrompt! },
    });

    // Clone locked question as editable DRAFT copy
    const cloneRes = await fetch(`${baseUrl}/api/question-bank/questions/${q1Id}/clone`, {
      method: 'POST',
      headers: { Cookie: inst1Cookie },
    });
    assert.equal(cloneRes.status, 201);
    const cloned = (await cloneRes.json()) as { question: { id: string; status: string; isLocked: boolean } };
    assert.equal(cloned.question.status, 'DRAFT');
    assert.equal(cloned.question.isLocked, false);
  });

  it('Analytics returns accurate DB counts across status, difficulty, topic, and reuse', async () => {
    const res = await fetch(`${baseUrl}/api/question-bank/analytics?courseId=${course1Id}`, {
      headers: { Cookie: inst1Cookie },
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      summary: { total: number; approved: number; draft: number; totalUsages: number };
      byDifficulty: Array<{ difficulty: string; count: number }>;
      byTopic: Array<{ topicTitle: string; count: number }>;
      mostReused: Array<{ usageCount: number }>;
    };
    assert.equal(body.summary.total, 5); // q1, qEasy, qDraft, q2 (imported), cloned
    assert.equal(body.summary.approved, 3);
    assert.equal(body.summary.draft, 2);
    assert.equal(body.summary.totalUsages, 3);
    assert.equal(body.byTopic.length, 2);
    assert.equal(body.mostReused[0].usageCount, 1);
    assert.ok(inst1Id.length > 0 && course2Id.length > 0);
  });
});
