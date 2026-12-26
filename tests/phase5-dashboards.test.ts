import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/server/app';
import { computeTopicStatsFromAttempts } from '../src/server/lib/analytics';
import { finalizeAttempt } from '../src/server/lib/grading';
import { prisma } from '../src/server/lib/prisma';

const prefix = 'p5test';
const pass = 'Password123!';

let server: http.Server;
let baseUrl: string;
let adminCookie = '';
let inst1Cookie = '';
let inst2Cookie = '';
let studentCookie = '';

let studentId = '';
let course1Id = '';
let topicAId = '';
let topicBId = '';
let topicCId = '';
let assessmentId = '';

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
  await prisma.course.deleteMany({ where: { code: { startsWith: 'P5TEST' } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });

  const hash = await bcrypt.hash(pass, 10);
  await prisma.user.create({
    data: { name: 'P5 Admin', email: `${prefix}-admin@example.com`, passwordHash: hash, role: 'ADMIN' },
  });
  const inst1 = await prisma.user.create({
    data: { name: 'P5 Inst 1', email: `${prefix}-inst1@example.com`, passwordHash: hash, role: 'INSTRUCTOR' },
  });
  const inst2 = await prisma.user.create({
    data: { name: 'P5 Inst 2', email: `${prefix}-inst2@example.com`, passwordHash: hash, role: 'INSTRUCTOR' },
  });
  const student = await prisma.user.create({
    data: { name: 'P5 Student', email: `${prefix}-s1@example.com`, passwordHash: hash, role: 'STUDENT' },
  });
  studentId = student.id;

  const course1 = await prisma.course.create({
    data: { code: 'P5TEST1', title: 'P5 Course One', instructorId: inst1.id },
  });
  course1Id = course1.id;
  await prisma.course.create({
    data: { code: 'P5TEST2', title: 'P5 Course Two', instructorId: inst2.id },
  });

  await prisma.enrollment.create({
    data: { courseId: course1Id, studentId },
  });

  // Topic A: weak WITH material (0/2 = 0%)
  const topicA = await prisma.topic.create({ data: { courseId: course1Id, title: 'Topic A Weak' } });
  topicAId = topicA.id;
  await prisma.material.create({
    data: { topicId: topicAId, title: 'Topic A Notes', type: 'TEXT', content: 'Review notes for Topic A.' },
  });

  // Topic B: weak WITHOUT material (1/3 = 33.33%)
  const topicB = await prisma.topic.create({ data: { courseId: course1Id, title: 'Topic B No Material' } });
  topicBId = topicB.id;

  // Topic C: EXACT 50% boundary (1/2 = 50% -> NOT weak)
  const topicC = await prisma.topic.create({ data: { courseId: course1Id, title: 'Topic C Fifty' } });
  topicCId = topicC.id;

  const makeQ = (topicId: string, prompt: string, correctIndex = 0) =>
    prisma.question.create({
      data: {
        topicId,
        createdById: inst1.id,
        prompt,
        options: ['Opt A', 'Opt B', 'Opt C', 'Opt D'],
        correctIndex,
        status: 'APPROVED',
      },
    });

  const [a1, a2, b1, b2, b3, c1, c2] = await Promise.all([
    makeQ(topicAId, 'A1?', 0),
    makeQ(topicAId, 'A2?', 0),
    makeQ(topicBId, 'B1?', 0),
    makeQ(topicBId, 'B2?', 0),
    makeQ(topicBId, 'B3?', 0),
    makeQ(topicCId, 'C1?', 0),
    makeQ(topicCId, 'C2?', 0),
  ]);

  const assessment = await prisma.assessment.create({
    data: {
      courseId: course1Id,
      title: 'P5 Analytics Quiz',
      durationMinutes: 30,
      passingMarks: 4,
      isPublished: true,
      publishedAt: new Date(),
      resultsReleased: false,
    },
  });
  assessmentId = assessment.id;

  await prisma.assessmentQuestion.createMany({
    data: [a1, a2, b1, b2, b3, c1, c2].map((q, idx) => ({
      assessmentId,
      questionId: q.id,
      orderIndex: idx,
      marks: 1,
    })),
  });

  // Student answers:
  // Topic A: a1 wrong (1), a2 unanswered -> 0/2 (0%)
  // Topic B: b1 correct (0), b2 wrong (1), b3 wrong (2) -> 1/3 (33.33%)
  // Topic C: c1 correct (0), c2 unanswered -> 1/2 (50% - NOT weak!)
  // Total: 2 / 7 (28.57%), failed (< 4 passingMarks)
  const attempt = await prisma.attempt.create({
    data: {
      assessmentId,
      studentId,
      status: 'IN_PROGRESS',
      startedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * 60_000),
    },
  });

  await prisma.answer.createMany({
    data: [
      { attemptId: attempt.id, questionId: a1.id, selectedIndex: 1 },
      { attemptId: attempt.id, questionId: b1.id, selectedIndex: 0 },
      { attemptId: attempt.id, questionId: b2.id, selectedIndex: 1 },
      { attemptId: attempt.id, questionId: b3.id, selectedIndex: 2 },
      { attemptId: attempt.id, questionId: c1.id, selectedIndex: 0 },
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
  await prisma.course.deleteMany({ where: { code: { startsWith: 'P5TEST' } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
});

describe('Phase 5: Dashboards & Weak-Topic Recommendations', () => {
  it('computeTopicStatsFromAttempts counts unanswered as wrong and treats exact 50% as NOT weak', () => {
    const stats = computeTopicStatsFromAttempts([
      {
        assessment: {
          course: { id: 'c1', code: 'CS1', title: 'CS1' },
          questions: [
            { questionId: 'q1', question: { topic: { id: 't50', title: 'Exact Fifty' } } },
            { questionId: 'q2', question: { topic: { id: 't50', title: 'Exact Fifty' } } },
            { questionId: 'q3', question: { topic: { id: 't33', title: 'One Third' } } },
            { questionId: 'q4', question: { topic: { id: 't33', title: 'One Third' } } },
            { questionId: 'q5', question: { topic: { id: 't33', title: 'One Third' } } },
          ],
        },
        answers: [
          { questionId: 'q1', isCorrect: true },
          // q2 unanswered -> counts as wrong -> 1/2 = 50%
          { questionId: 'q3', isCorrect: true },
          { questionId: 'q4', isCorrect: false },
          // q5 unanswered -> counts as wrong -> 1/3 = 33.33%
        ],
      },
    ]);

    const t33 = stats.find((s) => s.topicId === 't33')!;
    const t50 = stats.find((s) => s.topicId === 't50')!;
    assert.equal(t33.percentage, 33.33);
    assert.equal(t33.isWeak, true);
    assert.equal(t50.percentage, 50);
    assert.equal(t50.isWeak, false);
  });

  it('Unreleased results never affect student dashboard, scores, topics, or recommendations', async () => {
    const res = await fetch(`${baseUrl}/api/student/dashboard`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      summary: { releasedCount: number; averagePercentage: number | null; weakTopicCount: number };
      completedAssessments: Array<{ resultsReleased: boolean; score?: number; percentage?: number }>;
      topicPerformance: unknown[];
      recommendations: unknown[];
      releasedTrend: unknown[];
    };
    assert.equal(body.summary.releasedCount, 0);
    assert.equal(body.summary.averagePercentage, null);
    assert.equal(body.summary.weakTopicCount, 0);
    assert.equal(body.completedAssessments.length, 1);
    assert.equal(body.completedAssessments[0].resultsReleased, false);
    assert.equal(body.completedAssessments[0].score, undefined);
    assert.equal(body.completedAssessments[0].percentage, undefined);
    assert.deepEqual(body.topicPerformance, []);
    assert.deepEqual(body.recommendations, []);
    assert.deepEqual(body.releasedTrend, []);

    const dbRecs = await prisma.recommendation.findMany({ where: { studentId } });
    assert.equal(dbRecs.length, 0);
  });

  it('Instructor dashboard is strictly scoped to own courses and shows live analytics', async () => {
    const r1 = await fetch(`${baseUrl}/api/instructor/dashboard`, { headers: { Cookie: inst1Cookie } });
    assert.equal(r1.status, 200);
    const d1 = (await r1.json()) as {
      summary: { totalCourses: number; totalAttempts: number; averageScore: number; passRate: number; weakTopicCount: number };
      weakTopics: Array<{ topicId: string; percentage: number }>;
      studentPerformance: Array<{ studentId: string; averageScore: number; passRate: number }>;
    };
    assert.equal(d1.summary.totalCourses, 1);
    assert.equal(d1.summary.totalAttempts, 1);
    assert.equal(d1.summary.averageScore, 28.57);
    assert.equal(d1.summary.passRate, 0);
    assert.equal(d1.summary.weakTopicCount, 2);
    assert.deepEqual(
      d1.weakTopics.map((w) => w.topicId).sort(),
      [topicAId, topicBId].sort()
    );
    assert.equal(d1.studentPerformance[0].studentId, studentId);

    const r2 = await fetch(`${baseUrl}/api/instructor/dashboard`, { headers: { Cookie: inst2Cookie } });
    assert.equal(r2.status, 200);
    const d2 = (await r2.json()) as {
      summary: { totalCourses: number; totalAttempts: number; averageScore: number | null; passRate: number | null };
      weakTopics: unknown[];
      studentPerformance: unknown[];
    };
    assert.equal(d2.summary.totalCourses, 1);
    assert.equal(d2.summary.totalAttempts, 0);
    assert.equal(d2.summary.averageScore, null);
    assert.equal(d2.summary.passRate, null);
    assert.deepEqual(d2.weakTopics, []);
    assert.deepEqual(d2.studentPerformance, []);
  });

  it('Admin dashboard returns exact database counts', async () => {
    const [expectedStudents, expectedInstructors, expectedCourses, expectedAssessments] =
      await Promise.all([
        prisma.user.count({ where: { role: 'STUDENT' } }),
        prisma.user.count({ where: { role: 'INSTRUCTOR' } }),
        prisma.course.count(),
        prisma.assessment.count(),
      ]);

    const res = await fetch(`${baseUrl}/api/admin/dashboard`, { headers: { Cookie: adminCookie } });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      summary: {
        totalStudents: number;
        totalInstructors: number;
        totalCourses: number;
        totalAssessments: number;
      };
    };
    assert.equal(body.summary.totalStudents, expectedStudents);
    assert.equal(body.summary.totalInstructors, expectedInstructors);
    assert.equal(body.summary.totalCourses, expectedCourses);
    assert.equal(body.summary.totalAssessments, expectedAssessments);
  });

  it('After release, student dashboard shows topic scores and weak-topic recommendations (<50% only)', async () => {
    const rel = await fetch(`${baseUrl}/api/instructor/assessments/${assessmentId}/release-results`, {
      method: 'POST',
      headers: { Cookie: inst1Cookie },
    });
    assert.equal(rel.status, 200);

    const res = await fetch(`${baseUrl}/api/student/dashboard`, { headers: { Cookie: studentCookie } });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      summary: { releasedCount: number; averagePercentage: number; weakTopicCount: number };
      topicPerformance: Array<{ topicId: string; percentage: number; isWeak: boolean }>;
      recommendations: Array<{
        topicId: string;
        advice: string;
        materials: Array<{ title: string }>;
      }>;
    };

    assert.equal(body.summary.releasedCount, 1);
    assert.equal(body.summary.averagePercentage, 28.57);
    assert.equal(body.summary.weakTopicCount, 2);

    const tA = body.topicPerformance.find((t) => t.topicId === topicAId)!;
    const tB = body.topicPerformance.find((t) => t.topicId === topicBId)!;
    const tC = body.topicPerformance.find((t) => t.topicId === topicCId)!;
    assert.equal(tA.percentage, 0);
    assert.equal(tA.isWeak, true);
    assert.equal(tB.percentage, 33.33);
    assert.equal(tB.isWeak, true);
    assert.equal(tC.percentage, 50);
    assert.equal(tC.isWeak, false);

    // Recommendation for Topic A includes its material
    const recA = body.recommendations.find((r) => r.topicId === topicAId)!;
    assert.equal(recA.materials.length, 1);
    assert.equal(recA.materials[0].title, 'Topic A Notes');

    // Recommendation for Topic B has no material but still gives advice
    const recB = body.recommendations.find((r) => r.topicId === topicBId)!;
    assert.equal(recB.materials.length, 0);
    assert.ok(recB.advice.length > 20);

    // Topic C (exactly 50%) must NOT be recommended
    assert.equal(body.recommendations.some((r) => r.topicId === topicCId), false);

    // Persisted in Neon Recommendation table
    const dbRecs = await prisma.recommendation.findMany({ where: { studentId } });
    assert.deepEqual(
      dbRecs.map((r) => r.topicId).sort(),
      [topicAId, topicBId].sort()
    );
  });
});
