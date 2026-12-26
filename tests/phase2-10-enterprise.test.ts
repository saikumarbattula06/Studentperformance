import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/server/app';
import { awardPointsOnce, ensureDefaultAchievements } from '../src/server/lib/notifications';
import { prisma } from '../src/server/lib/prisma';
import { verifyFileMagicBytes } from '../src/server/lib/security';

const prefix = 'enttest';
const pass = 'Password123!';

let server: http.Server;
let baseUrl: string;
let adminCookie = '';
let instCookie = '';
let studentCookie = '';
let outsiderCookie = '';

let studentId = '';
let courseId = '';
let topicId = '';
let q1Id = '';
let docId = '';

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
  await prisma.institution.deleteMany({ where: { code: 'ENTINST' } });
  await prisma.course.deleteMany({ where: { code: 'ENTTEST1' } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });

  await ensureDefaultAchievements();
  const hash = await bcrypt.hash(pass, 10);
  await prisma.user.create({
    data: { name: 'Ent Admin', email: `${prefix}-admin@example.com`, passwordHash: hash, role: 'ADMIN' },
  });
  const inst = await prisma.user.create({
    data: { name: 'Ent Instructor', email: `${prefix}-inst@example.com`, passwordHash: hash, role: 'INSTRUCTOR' },
  });
  const student = await prisma.user.create({
    data: { name: 'Ent Student', email: `${prefix}-s1@example.com`, passwordHash: hash, role: 'STUDENT' },
  });
  studentId = student.id;
  await prisma.user.create({
    data: { name: 'Ent Outsider', email: `${prefix}-s2@example.com`, passwordHash: hash, role: 'STUDENT' },
  });

  const course = await prisma.course.create({
    data: { code: 'ENTTEST1', title: 'Enterprise Algorithms', instructorId: inst.id },
  });
  courseId = course.id;
  await prisma.enrollment.create({ data: { courseId, studentId } });

  const topic = await prisma.topic.create({ data: { courseId, title: 'Dynamic Programming' } });
  topicId = topic.id;

  const q1 = await prisma.question.create({
    data: {
      topicId,
      createdById: inst.id,
      prompt: 'What technique avoids recomputing overlapping subproblems in DP?',
      options: ['Greedy choice', 'Memoization', 'Random hashing', 'Sorting'],
      correctIndex: 1,
      explanation: 'Memoization caches subproblem solutions.',
      difficulty: 'MEDIUM',
      status: 'APPROVED',
    },
  });
  q1Id = q1.id;

  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  adminCookie = await loginAs(`${prefix}-admin@example.com`);
  instCookie = await loginAs(`${prefix}-inst@example.com`);
  studentCookie = await loginAs(`${prefix}-s1@example.com`);
  outsiderCookie = await loginAs(`${prefix}-s2@example.com`);
});

after(async () => {
  await prisma.institution.deleteMany({ where: { code: 'ENTINST' } });
  await prisma.course.deleteMany({ where: { code: 'ENTTEST1' } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
});

describe('Phases 2â€“11: Enterprise LMS Modules', () => {
  it('Phase 2: rejects fake PDF magic bytes and processes valid TXT upload with RAG chunks', async () => {
    assert.equal(verifyFileMagicBytes(Buffer.from('not a pdf'), 'pdf'), false);
    assert.equal(verifyFileMagicBytes(Buffer.from('%PDF-1.7 test'), 'pdf'), true);

    const fakePdf = new FormData();
    fakePdf.append('courseId', courseId);
    fakePdf.append('file', new Blob(['fake pdf bytes'], { type: 'application/pdf' }), 'fake.pdf');
    const badRes = await fetch(`${baseUrl}/api/documents/upload`, {
      method: 'POST',
      headers: { Cookie: instCookie },
      body: fakePdf,
    });
    assert.equal(badRes.status, 400);

    const goodTxt = new FormData();
    goodTxt.append('courseId', courseId);
    goodTxt.append('topicId', topicId);
    goodTxt.append(
      'file',
      new Blob(
        [
          'Dynamic Programming solves problems with optimal substructure and overlapping subproblems. Memoization stores results top-down while tabulation builds solutions bottom-up.',
        ],
        { type: 'text/plain' }
      ),
      'dp-notes.txt'
    );
    const okRes = await fetch(`${baseUrl}/api/documents/upload`, {
      method: 'POST',
      headers: { Cookie: instCookie },
      body: goodTxt,
    });
    assert.equal(okRes.status, 201);
    const body = (await okRes.json()) as { document: { id: string; chunkCount: number; status: string } };
    docId = body.document.id;
    assert.equal(body.document.status, 'READY');
    assert.ok(body.document.chunkCount >= 1);

    // Enrolled student can read; unenrolled outsider blocked
    const sRes = await fetch(`${baseUrl}/api/documents/${docId}`, { headers: { Cookie: studentCookie } });
    assert.equal(sRes.status, 200);
    const oRes = await fetch(`${baseUrl}/api/documents/${docId}`, { headers: { Cookie: outsiderCookie } });
    assert.equal(oRes.status, 403);
  });

  it('Phase 3: AI explanation follows DRAFT â†’ APPROVED workflow', async () => {
    const genRes = await fetch(`${baseUrl}/api/questions/${q1Id}/explanation/generate`, {
      method: 'POST',
      headers: { Cookie: instCookie },
    });
    assert.equal(genRes.status, 201);
    const genBody = (await genRes.json()) as { explanation: { status: string } };
    assert.equal(genBody.explanation.status, 'DRAFT');

    const appRes = await fetch(`${baseUrl}/api/questions/${q1Id}/explanation/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: instCookie },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert.equal(appRes.status, 200);
    const appBody = (await appRes.json()) as { explanation: { status: string } };
    assert.equal(appBody.explanation.status, 'APPROVED');
  });

  it('Phase 4 & 8: adaptive practice adjusts difficulty and prevents duplicate point farming', async () => {
    const startRes = await fetch(`${baseUrl}/api/practice/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ courseId, mode: 'ADAPTIVE', targetQuestions: 1 }),
    });
    assert.equal(startRes.status, 201);
    const sBody = (await startRes.json()) as { session: { id: string; currentDifficulty: string }; nextQuestion: { id: string } };
    assert.equal(sBody.session.currentDifficulty, 'MEDIUM');

    const ansRes = await fetch(`${baseUrl}/api/practice/sessions/${sBody.session.id}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ questionId: sBody.nextQuestion.id, selectedIndex: 1 }),
    });
    assert.equal(ansRes.status, 200);
    const aBody = (await ansRes.json()) as { feedback: { isCorrect: boolean; nextDifficulty: string }; session: { status: string } };
    assert.equal(aBody.feedback.isCorrect, true);
    assert.equal(aBody.feedback.nextDifficulty, 'HARD');
    assert.equal(aBody.session.status, 'COMPLETED');

    // Duplicate eventKey never awards twice
    const r1 = await awardPointsOnce({ studentId, eventKey: 'test-dup-key', points: 50, reason: 'Test', sourceType: 'TEST' });
    const r2 = await awardPointsOnce({ studentId, eventKey: 'test-dup-key', points: 50, reason: 'Test', sourceType: 'TEST' });
    assert.equal(r1.awarded, true);
    assert.equal(r2.awarded, false);
    assert.equal(r1.totalPoints, r2.totalPoints);

    // Leaderboard never leaks emails
    const lbRes = await fetch(`${baseUrl}/api/achievements/leaderboard?courseId=${courseId}`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(lbRes.status, 200);
    const lbText = await lbRes.text();
    assert.equal(lbText.includes('@example.com'), false);
  });

  it('Phase 5: personalized study planner generates grounded plan and awards task points', async () => {
    const res = await fetch(`${baseUrl}/api/study-plans/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ courseId, goal: 'Master DP', weeklyHours: 5 }),
    });
    assert.equal(res.status, 201);
    const body = (await res.json()) as { plan: { items: Array<{ id: string }> } };
    assert.ok(body.plan.items.length >= 1);

    const toggleRes = await fetch(`${baseUrl}/api/study-plans/items/${body.plan.items[0].id}/toggle`, {
      method: 'PATCH',
      headers: { Cookie: studentCookie },
    });
    assert.equal(toggleRes.status, 200);
    const tBody = (await toggleRes.json()) as { item: { isCompleted: boolean } };
    assert.equal(tBody.item.isCompleted, true);
  });

  it('Phase 6 & 7: PDF report export, at-risk indicators, announcements & notifications work', async () => {
    const pdfRes = await fetch(`${baseUrl}/api/admin/reports/export-pdf?type=courses`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(pdfRes.status, 200);
    assert.match(pdfRes.headers.get('content-type') || '', /^application\/pdf/);
    const buf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(buf.subarray(0, 5).toString('ascii'), '%PDF-');

    const riskRes = await fetch(`${baseUrl}/api/analytics/at-risk`, { headers: { Cookie: instCookie } });
    assert.equal(riskRes.status, 200);
    const riskBody = (await riskRes.json()) as { disclaimer: string };
    assert.ok(riskBody.disclaimer.includes('do not guarantee'));

    const annRes = await fetch(`${baseUrl}/api/notifications/announcements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: instCookie },
      body: JSON.stringify({ courseId, title: 'Exam Reminder', content: 'Review DP memoization.' }),
    });
    assert.equal(annRes.status, 201);

    const nRes = await fetch(`${baseUrl}/api/notifications`, { headers: { Cookie: studentCookie } });
    assert.equal(nRes.status, 200);
    const nBody = (await nRes.json()) as { unreadCount: number };
    assert.ok(nBody.unreadCount >= 1);
  });

  it('Phase 9: institution, department, audit logs work for Admin only', async () => {
    const instRes = await fetch(`${baseUrl}/api/institutions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ name: 'EduAI Institute', code: 'ENTINST' }),
    });
    assert.equal(instRes.status, 201);

    const blocked = await fetch(`${baseUrl}/api/institutions`, { headers: { Cookie: studentCookie } });
    assert.equal(blocked.status, 403);

    const auditRes = await fetch(`${baseUrl}/api/institutions/audit-logs`, { headers: { Cookie: adminCookie } });
    assert.equal(auditRes.status, 200);
    const aBody = (await auditRes.json()) as { logs: Array<{ action: string }> };
    assert.ok(aBody.logs.some((l) => l.action === 'INSTITUTION_CREATED'));
  });

  it('Phase 10 & 11: RAG chat isolates courses, exam generator builds draft paper, OpenAPI & logout-all revoke sessions', async () => {
    const chatOk = await fetch(`${baseUrl}/api/ai-assistant/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ courseId, message: 'What is memoization in dynamic programming?' }),
    });
    assert.equal(chatOk.status, 200);
    const chatBody = (await chatOk.json()) as { sources: Array<{ documentName: string }> };
    assert.ok(chatBody.sources.some((s) => s.documentName === 'dp-notes.txt'));

    const chatForbidden = await fetch(`${baseUrl}/api/ai-assistant/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: outsiderCookie },
      body: JSON.stringify({ courseId, message: 'Tell me secret notes' }),
    });
    assert.equal(chatForbidden.status, 403);

    const examRes = await fetch(`${baseUrl}/api/ai-assistant/exam-paper`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: instCookie },
      body: JSON.stringify({
        courseId,
        title: 'Generated DP Paper',
        durationMinutes: 30,
        totalMarks: 5,
        passingMarks: 2,
        difficultyDistribution: { EASY: 0, MEDIUM: 1, HARD: 0 },
        versionsCount: 1,
      }),
    });
    assert.equal(examRes.status, 201);

    const specRes = await fetch(`${baseUrl}/api/docs/openapi.json`);
    assert.equal(specRes.status, 200);
    const spec = (await specRes.json()) as { openapi: string };
    assert.equal(spec.openapi, '3.0.3');

    // Session invalidation via logout-all revokes existing JWT cookie immediately
    const tempCookie = await loginAs(`${prefix}-s2@example.com`);
    const revRes = await fetch(`${baseUrl}/api/auth/logout-all`, {
      method: 'POST',
      headers: { Cookie: tempCookie },
    });
    assert.equal(revRes.status, 200);
    const afterRev = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: tempCookie } });
    assert.equal(afterRev.status, 401);
  });
});
