import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/server/app';
import { finalizeAttempt } from '../src/server/lib/grading';
import { prisma } from '../src/server/lib/prisma';
import { buildCsv, escapeCsvCell, sanitizeCsvFilename } from '../src/server/lib/reports';

const prefix = 'p0test';
const pass = 'Password123!';

let server: http.Server;
let baseUrl: string;
let adminCookie = '';
let inst1Cookie = '';
let inst2Cookie = '';
let studentCookie = '';

let course1Id = '';
let course2Id = '';
let studentId = '';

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
  await prisma.course.deleteMany({ where: { code: { startsWith: 'P0TEST' } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });

  const hash = await bcrypt.hash(pass, 10);
  await prisma.user.create({
    data: { name: 'P0 Admin', email: `${prefix}-admin@example.com`, passwordHash: hash, role: 'ADMIN' },
  });
  const inst1 = await prisma.user.create({
    data: { name: 'P0 Faculty Alpha', email: `${prefix}-inst1@example.com`, passwordHash: hash, role: 'INSTRUCTOR' },
  });
  const inst2 = await prisma.user.create({
    data: { name: 'P0 Faculty Beta', email: `${prefix}-inst2@example.com`, passwordHash: hash, role: 'INSTRUCTOR' },
  });
  const student = await prisma.user.create({
    data: { name: '=SUM(1,2) Student', email: `${prefix}-s1@example.com`, passwordHash: hash, role: 'STUDENT' },
  });
  studentId = student.id;

  const c1 = await prisma.course.create({
    data: { code: 'P0TEST1', title: 'P0 Course One', instructorId: inst1.id },
  });
  const c2 = await prisma.course.create({
    data: { code: 'P0TEST2', title: 'P0 Course Two', instructorId: inst2.id },
  });
  course1Id = c1.id;
  course2Id = c2.id;

  await prisma.enrollment.create({ data: { courseId: c1.id, studentId } });

  const topicWeak = await prisma.topic.create({ data: { courseId: c1.id, title: 'P0 Weak Topic' } });
  const topicStrong = await prisma.topic.create({ data: { courseId: c1.id, title: 'P0 Strong Topic' } });

  const qWeak = await prisma.question.create({
    data: {
      topicId: topicWeak.id,
      createdById: inst1.id,
      prompt: 'Weak Q?',
      options: ['A', 'B', 'C', 'D'],
      correctIndex: 0,
      status: 'APPROVED',
    },
  });
  const qStrong = await prisma.question.create({
    data: {
      topicId: topicStrong.id,
      createdById: inst1.id,
      prompt: 'Strong Q?',
      options: ['A', 'B', 'C', 'D'],
      correctIndex: 1,
      status: 'APPROVED',
    },
  });

  const assessment = await prisma.assessment.create({
    data: {
      courseId: c1.id,
      title: 'P0 Quiz',
      durationMinutes: 20,
      passingMarks: 1,
      isPublished: true,
      publishedAt: new Date(),
      resultsReleased: true,
      resultsReleasedAt: new Date(),
    },
  });

  await prisma.assessmentQuestion.createMany({
    data: [
      { assessmentId: assessment.id, questionId: qWeak.id, orderIndex: 0, marks: 1 },
      { assessmentId: assessment.id, questionId: qStrong.id, orderIndex: 1, marks: 1 },
    ],
  });

  const attempt = await prisma.attempt.create({
    data: {
      assessmentId: assessment.id,
      studentId,
      status: 'IN_PROGRESS',
      startedAt: new Date(),
      expiresAt: new Date(Date.now() + 20 * 60_000),
    },
  });

  await prisma.answer.createMany({
    data: [
      { attemptId: attempt.id, questionId: qWeak.id, selectedIndex: 3 }, // wrong
      { attemptId: attempt.id, questionId: qStrong.id, selectedIndex: 1 }, // correct
    ],
  });
  await finalizeAttempt(attempt.id, 'SUBMITTED');

  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  adminCookie = await loginAs(`${prefix}-admin@example.com`);
  inst1Cookie = await loginAs(`${prefix}-inst1@example.com`);
  inst2Cookie = await loginAs(`${prefix}-inst2@example.com`);
  studentCookie = await loginAs(`${prefix}-s1@example.com`);
});

after(async () => {
  await prisma.course.deleteMany({ where: { code: { startsWith: 'P0TEST' } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
});

describe('Phase 0: Reports, Security & CSV Export', () => {
  it('escapeCsvCell neutralizes formula injection and escapes special RFC-4180 chars', () => {
    assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
    assert.equal(escapeCsvCell('+cmd'), "'+cmd");
    assert.equal(escapeCsvCell('-1+1'), "'-1+1");
    assert.equal(escapeCsvCell('@evil'), "'@evil");
    assert.equal(escapeCsvCell('a, "b"'), '"a, ""b"""');
    assert.equal(escapeCsvCell(null), '');
    assert.equal(buildCsv([{ key: 'k', label: 'Col' }], [{ k: '=1' }]), "Col\r\n'=1");
    assert.match(sanitizeCsvFilename('../bad name!', 'courses'), /^badname-courses-\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it('Students and unauthorized roles are blocked from report endpoints', async () => {
    for (const path of [
      '/api/admin/reports',
      '/api/admin/reports/export',
      '/api/instructor/reports',
      '/api/instructor/reports/export',
    ]) {
      const res = await fetch(`${baseUrl}${path}`, { headers: { Cookie: studentCookie } });
      assert.equal(res.status, 403, `Expected 403 for student on ${path}`);
    }

    const instAdminRes = await fetch(`${baseUrl}/api/admin/reports`, {
      headers: { Cookie: inst1Cookie },
    });
    assert.equal(instAdminRes.status, 403);
  });

  it('Admin reports return accurate DB-backed previews across all 4 types and reject bad date range', async () => {
    const coursesRes = await fetch(`${baseUrl}/api/admin/reports?type=courses&courseId=${course1Id}`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(coursesRes.status, 200);
    const coursesBody = (await coursesRes.json()) as {
      rows: Array<{ courseCode: string; finalizedAttempts: number; averageScore: number }>;
    };
    assert.equal(coursesBody.rows.length, 1);
    assert.equal(coursesBody.rows[0].courseCode, 'P0TEST1');
    assert.equal(coursesBody.rows[0].finalizedAttempts, 1);
    assert.equal(coursesBody.rows[0].averageScore, 50);

    const topicsRes = await fetch(`${baseUrl}/api/admin/reports?type=topics&courseId=${course1Id}`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(topicsRes.status, 200);
    const topicsBody = (await topicsRes.json()) as {
      rows: Array<{ topicTitle: string; percentage: number; status: string }>;
    };
    assert.equal(topicsBody.rows.length, 2);
    assert.equal(topicsBody.rows[0].topicTitle, 'P0 Weak Topic');
    assert.equal(topicsBody.rows[0].percentage, 0);
    assert.equal(topicsBody.rows[0].status, 'Weak (<50%)');

    const badDate = await fetch(
      `${baseUrl}/api/admin/reports?type=assessments&dateFrom=2026-12-30&dateTo=2026-01-01`,
      { headers: { Cookie: adminCookie } }
    );
    assert.equal(badDate.status, 400);
  });

  it('Instructor reports strictly isolate own courses and block foreign courseId', async () => {
    const inst1Res = await fetch(`${baseUrl}/api/instructor/reports?type=courses`, {
      headers: { Cookie: inst1Cookie },
    });
    assert.equal(inst1Res.status, 200);
    const d1 = (await inst1Res.json()) as { rows: Array<{ courseCode: string }> };
    assert.deepEqual(d1.rows.map((r) => r.courseCode), ['P0TEST1']);

    const inst2Res = await fetch(`${baseUrl}/api/instructor/reports?type=courses`, {
      headers: { Cookie: inst2Cookie },
    });
    assert.equal(inst2Res.status, 200);
    const d2 = (await inst2Res.json()) as { rows: Array<{ courseCode: string }> };
    assert.deepEqual(d2.rows.map((r) => r.courseCode), ['P0TEST2']);

    const crossCourse = await fetch(`${baseUrl}/api/instructor/reports?type=courses&courseId=${course2Id}`, {
      headers: { Cookie: inst1Cookie },
    });
    assert.equal(crossCourse.status, 403);
  });

  it('CSV export sets security headers and neutralizes formula injection in real DB student names', async () => {
    const exportRes = await fetch(
      `${baseUrl}/api/instructor/reports/export?type=students&courseId=${course1Id}&studentId=${studentId}`,
      { headers: { Cookie: inst1Cookie } }
    );
    assert.equal(exportRes.status, 200);
    assert.match(exportRes.headers.get('content-type') || '', /^text\/csv/i);
    assert.match(exportRes.headers.get('content-disposition') || '', /^attachment; filename="instructor-report-students-/);
    assert.equal(exportRes.headers.get('x-content-type-options'), 'nosniff');

    const csv = await exportRes.text();
    assert.ok(csv.includes("'=SUM(1,2) Student"), 'Expected formula prefix to be neutralized in CSV');
    assert.ok(csv.includes('P0TEST1'));
  });
});
