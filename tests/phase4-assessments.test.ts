import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/server/app';
import { prisma } from '../src/server/lib/prisma';

const prefix = 'p4test';
const pass = 'Password123!';

let server: http.Server;
let baseUrl: string;
let instCookie = '';
let enrolledCookie = '';
let unenrolledCookie = '';

let courseId = '';
let topicId = '';
let draftQuestionId = '';
let approvedQ1Id = '';
let approvedQ2Id = '';
let assessmentId = '';
let enrolledAttemptId = '';
let expiredStudentId = '';
let expiredCookie = '';
let expiredAttemptId = '';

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
  await prisma.course.deleteMany({ where: { code: 'P4TEST1' } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });

  const hash = await bcrypt.hash(pass, 10);
  const inst = await prisma.user.create({
    data: { name: 'P4 Inst', email: `${prefix}-inst@example.com`, passwordHash: hash, role: 'INSTRUCTOR' },
  });
  const enrolled = await prisma.user.create({
    data: { name: 'P4 Student', email: `${prefix}-s1@example.com`, passwordHash: hash, role: 'STUDENT' },
  });
  await prisma.user.create({
    data: { name: 'P4 Outsider', email: `${prefix}-s2@example.com`, passwordHash: hash, role: 'STUDENT' },
  });
  const expStudent = await prisma.user.create({
    data: { name: 'P4 Expired', email: `${prefix}-s3@example.com`, passwordHash: hash, role: 'STUDENT' },
  });
  expiredStudentId = expStudent.id;

  const course = await prisma.course.create({
    data: { code: 'P4TEST1', title: 'P4 Course', instructorId: inst.id },
  });
  courseId = course.id;

  await prisma.enrollment.createMany({
    data: [
      { courseId, studentId: enrolled.id },
      { courseId, studentId: expStudent.id },
    ],
  });

  const topic = await prisma.topic.create({
    data: { courseId, title: 'Sorting' },
  });
  topicId = topic.id;

  const qDraft = await prisma.question.create({
    data: {
      topicId,
      createdById: inst.id,
      prompt: 'Draft question?',
      options: ['A', 'B', 'C', 'D'],
      correctIndex: 0,
      status: 'DRAFT',
    },
  });
  draftQuestionId = qDraft.id;

  const q1 = await prisma.question.create({
    data: {
      topicId,
      createdById: inst.id,
      prompt: 'Merge sort worst-case time complexity?',
      options: ['O(n)', 'O(n log n)', 'O(n^2)', 'O(log n)'],
      correctIndex: 1,
      explanation: 'Merge sort divides and merges in O(n log n).',
      difficulty: 'EASY',
      status: 'APPROVED',
    },
  });
  approvedQ1Id = q1.id;

  const q2 = await prisma.question.create({
    data: {
      topicId,
      createdById: inst.id,
      prompt: 'Which sort is stable by default?',
      options: ['Heap sort', 'Quick sort', 'Merge sort', 'Selection sort'],
      correctIndex: 2,
      explanation: 'Merge sort preserves relative order of equal keys.',
      difficulty: 'MEDIUM',
      status: 'APPROVED',
    },
  });
  approvedQ2Id = q2.id;

  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  instCookie = await loginAs(`${prefix}-inst@example.com`);
  enrolledCookie = await loginAs(`${prefix}-s1@example.com`);
  unenrolledCookie = await loginAs(`${prefix}-s2@example.com`);
  expiredCookie = await loginAs(`${prefix}-s3@example.com`);
});

after(async () => {
  await prisma.course.deleteMany({ where: { code: 'P4TEST1' } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
});

describe('Phase 4: Assessments, Timer, Autosave & Grading', () => {
  it('Instructor creates assessment, blocks DRAFT questions, adds APPROVED questions, publishes & locks', async () => {
    const createRes = await fetch(`${baseUrl}/api/instructor/courses/${courseId}/assessments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: instCookie },
      body: JSON.stringify({ title: 'Sorting Quiz', durationMinutes: 15, passingMarks: 2 }),
    });
    assert.equal(createRes.status, 201);
    assessmentId = ((await createRes.json()) as { assessment: { id: string } }).assessment.id;

    // Publish with 0 questions rejected
    const emptyPub = await fetch(`${baseUrl}/api/instructor/assessments/${assessmentId}/publish`, {
      method: 'POST',
      headers: { Cookie: instCookie },
    });
    assert.equal(emptyPub.status, 400);

    // DRAFT question rejected
    const draftAdd = await fetch(`${baseUrl}/api/instructor/assessments/${assessmentId}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: instCookie },
      body: JSON.stringify({ questionId: draftQuestionId, marks: 1 }),
    });
    assert.equal(draftAdd.status, 400);

    // Add 2 approved questions (2 marks each => total 4)
    const add1 = await fetch(`${baseUrl}/api/instructor/assessments/${assessmentId}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: instCookie },
      body: JSON.stringify({ questionId: approvedQ1Id, marks: 2 }),
    });
    assert.equal(add1.status, 201);

    const add2 = await fetch(`${baseUrl}/api/instructor/assessments/${assessmentId}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: instCookie },
      body: JSON.stringify({ questionId: approvedQ2Id, marks: 2 }),
    });
    assert.equal(add2.status, 201);

    // Draft assessment invisible to students
    const unpubStart = await fetch(`${baseUrl}/api/student/assessments/${assessmentId}/start`, {
      method: 'POST',
      headers: { Cookie: enrolledCookie },
    });
    assert.equal(unpubStart.status, 404);

    // Publish assessment
    const pub = await fetch(`${baseUrl}/api/instructor/assessments/${assessmentId}/publish`, {
      method: 'POST',
      headers: { Cookie: instCookie },
    });
    assert.equal(pub.status, 200);

    // Published assessment & questions are locked
    const editAss = await fetch(`${baseUrl}/api/instructor/assessments/${assessmentId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: instCookie },
      body: JSON.stringify({ title: 'Changed Title' }),
    });
    assert.equal(editAss.status, 409);

    const editQ = await fetch(`${baseUrl}/api/instructor/questions/${approvedQ1Id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: instCookie },
      body: JSON.stringify({
        prompt: 'Edited?',
        options: ['1', '2', '3', '4'],
        correctIndex: 0,
        explanation: '',
        difficulty: 'EASY',
      }),
    });
    assert.equal(editQ.status, 409);

    const unapproveQ = await fetch(`${baseUrl}/api/instructor/questions/${approvedQ1Id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: instCookie },
      body: JSON.stringify({ status: 'DRAFT' }),
    });
    assert.equal(unapproveQ.status, 409);
  });

  it('Only enrolled students can start; concurrent start resumes same attempt and timer', async () => {
    const outsider = await fetch(`${baseUrl}/api/student/assessments/${assessmentId}/start`, {
      method: 'POST',
      headers: { Cookie: unenrolledCookie },
    });
    assert.equal(outsider.status, 403);

    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/student/assessments/${assessmentId}/start`, {
        method: 'POST',
        headers: { Cookie: enrolledCookie },
      }),
      fetch(`${baseUrl}/api/student/assessments/${assessmentId}/start`, {
        method: 'POST',
        headers: { Cookie: enrolledCookie },
      }),
    ]);
    assert.ok(r1.status === 200 || r1.status === 201);
    assert.ok(r2.status === 200 || r2.status === 201);
    const b1 = (await r1.json()) as { attempt: { id: string; startedAt: string; expiresAt: string } };
    const b2 = (await r2.json()) as { attempt: { id: string; startedAt: string; expiresAt: string } };
    assert.equal(b1.attempt.id, b2.attempt.id);
    assert.equal(b1.attempt.startedAt, b2.attempt.startedAt);
    assert.equal(b1.attempt.expiresAt, b2.attempt.expiresAt);
    enrolledAttemptId = b1.attempt.id;

    // Timer matches 15 minutes
    const diffMs = new Date(b1.attempt.expiresAt).getTime() - new Date(b1.attempt.startedAt).getTime();
    assert.equal(diffMs, 15 * 60 * 1000);

    // No answers or scores leaked
    const serialized = JSON.stringify(b1);
    assert.equal(serialized.includes('correctIndex'), false);
    assert.equal(serialized.includes('explanation'), false);
    assert.equal(serialized.includes('"score"'), false);
  });

  it('Autosaves answers, submits transactionally once, and hides results before release', async () => {
    // Save 1 right answer (q1 -> 1 = 2 marks) and 1 wrong answer (q2 -> 0 = 0 marks)
    const s1 = await fetch(`${baseUrl}/api/student/attempts/${enrolledAttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: enrolledCookie },
      body: JSON.stringify({ questionId: approvedQ1Id, selectedIndex: 1 }),
    });
    assert.equal(s1.status, 200);

    const s2 = await fetch(`${baseUrl}/api/student/attempts/${enrolledAttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: enrolledCookie },
      body: JSON.stringify({ questionId: approvedQ2Id, selectedIndex: 0 }),
    });
    assert.equal(s2.status, 200);

    // Concurrent double submit must be idempotent and never leak scores
    const [sub1, sub2] = await Promise.all([
      fetch(`${baseUrl}/api/student/attempts/${enrolledAttemptId}/submit`, {
        method: 'POST',
        headers: { Cookie: enrolledCookie },
      }),
      fetch(`${baseUrl}/api/student/attempts/${enrolledAttemptId}/submit`, {
        method: 'POST',
        headers: { Cookie: enrolledCookie },
      }),
    ]);
    assert.equal(sub1.status, 200);
    assert.equal(sub2.status, 200);
    const d1 = (await sub1.json()) as { attempt: { status: string; submittedAt: string; score?: number } };
    const d2 = (await sub2.json()) as { attempt: { status: string; submittedAt: string; score?: number } };
    assert.equal(d1.attempt.status, 'SUBMITTED');
    assert.equal(d1.attempt.submittedAt, d2.attempt.submittedAt);
    assert.equal(d1.attempt.score, undefined);
    assert.equal(JSON.stringify(d1).includes('correctIndex'), false);

    // Cannot change answer after submit
    const lateSave = await fetch(`${baseUrl}/api/student/attempts/${enrolledAttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: enrolledCookie },
      body: JSON.stringify({ questionId: approvedQ2Id, selectedIndex: 2 }),
    });
    assert.equal(lateSave.status, 409);
  });

  it('Rejects answer changes after expiresAt and finalizes expired attempt on next request', async () => {
    const startRes = await fetch(`${baseUrl}/api/student/assessments/${assessmentId}/start`, {
      method: 'POST',
      headers: { Cookie: expiredCookie },
    });
    assert.equal(startRes.status, 201);
    expiredAttemptId = ((await startRes.json()) as { attempt: { id: string } }).attempt.id;

    // Force expiresAt into the past in the database
    await prisma.attempt.update({
      where: { id: expiredAttemptId },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const lateAns = await fetch(`${baseUrl}/api/student/attempts/${expiredAttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: expiredCookie },
      body: JSON.stringify({ questionId: approvedQ1Id, selectedIndex: 1 }),
    });
    assert.equal(lateAns.status, 409);
    const errBody = (await lateAns.json()) as { code: string };
    assert.equal(errBody.code, 'ATTEMPT_EXPIRED');

    const dbAttempt = await prisma.attempt.findUnique({ where: { id: expiredAttemptId } });
    assert.equal(dbAttempt?.status, 'EXPIRED');
    assert.equal(dbAttempt?.score, 0);
    assert.equal(expiredStudentId, dbAttempt?.studentId);
  });

  it('Reveals accurate server-graded scores and explanations only after instructor releases results', async () => {
    const relRes = await fetch(`${baseUrl}/api/instructor/assessments/${assessmentId}/release-results`, {
      method: 'POST',
      headers: { Cookie: instCookie },
    });
    assert.equal(relRes.status, 200);

    const viewRes = await fetch(`${baseUrl}/api/student/attempts/${enrolledAttemptId}`, {
      headers: { Cookie: enrolledCookie },
    });
    assert.equal(viewRes.status, 200);
    const body = (await viewRes.json()) as {
      attempt: { score: number; totalMarks: number; percentage: number; passed: boolean };
      questions: Array<{ id: string; correctIndex: number; isCorrect: boolean; marksAwarded: number }>;
    };
    assert.equal(body.attempt.score, 2);
    assert.equal(body.attempt.totalMarks, 4);
    assert.equal(body.attempt.percentage, 50);
    assert.equal(body.attempt.passed, true);
    assert.equal(body.questions[0].correctIndex, 1);
    assert.equal(body.questions[0].isCorrect, true);
    assert.equal(body.questions[1].correctIndex, 2);
    assert.equal(body.questions[1].isCorrect, false);
  });
});
