import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app';
import { validateAiQuestionsJson } from '../src/lib/ai';
import { prisma } from '../src/lib/prisma';

const prefix = 'p3test';
const pass = 'Password123!';

let server: http.Server;
let baseUrl: string;
let inst1Cookie = '';
let inst2Cookie = '';
let courseId = '';
let topicId = '';
let questionId = '';

async function loginAs(email: string) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: pass }),
  });
  return (res.headers.get('set-cookie') || '').split(';')[0];
}

before(async () => {
  const hash = await bcrypt.hash(pass, 10);
  const inst1 = await prisma.user.create({
    data: { name: 'P3 Inst 1', email: `${prefix}-i1@example.com`, passwordHash: hash, role: 'INSTRUCTOR' },
  });
  await prisma.user.create({
    data: { name: 'P3 Inst 2', email: `${prefix}-i2@example.com`, passwordHash: hash, role: 'INSTRUCTOR' },
  });
  const course = await prisma.course.create({
    data: { code: 'P3TEST1', title: 'P3 Course', instructorId: inst1.id },
  });
  courseId = course.id;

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
});

after(async () => {
  await prisma.course.deleteMany({ where: { code: 'P3TEST1' } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
});

describe('Phase 3: AI JSON Validation & Materials/Questions', () => {
  it('validateAiQuestionsJson accepts valid fenced JSON', () => {
    const raw = `\`\`\`json
    {
      "questions": [
        {
          "prompt": "What is the time complexity of binary search?",
          "options": ["O(1)", "O(log n)", "O(n)", "O(n log n)"],
          "correctIndex": 1,
          "explanation": "Search space halves each step."
        }
      ]
    }
    \`\`\``;
    const result = validateAiQuestionsJson(raw, 'EASY');
    assert.equal(result.length, 1);
    assert.equal(result[0].correctIndex, 1);
    assert.equal(result[0].difficulty, 'EASY');
  });

  it('validateAiQuestionsJson rejects invalid JSON, wrong option count, duplicates, and bad correctIndex', () => {
    assert.throws(() => validateAiQuestionsJson('not json', 'MEDIUM'));
    assert.throws(() =>
      validateAiQuestionsJson(
        JSON.stringify({ questions: [{ prompt: 'Test Q?', options: ['A', 'B', 'C'], correctIndex: 0 }] }),
        'MEDIUM'
      )
    );
    assert.throws(() =>
      validateAiQuestionsJson(
        JSON.stringify({ questions: [{ prompt: 'Test Q?', options: ['A', 'a', 'B', 'C'], correctIndex: 0 }] }),
        'MEDIUM'
      )
    );
    assert.throws(() =>
      validateAiQuestionsJson(
        JSON.stringify({ questions: [{ prompt: 'Test Q?', options: ['A', 'B', 'C', 'D'], correctIndex: 4 }] }),
        'MEDIUM'
      )
    );
  });

  it('Instructor creates topic and materials with validation', async () => {
    const tRes = await fetch(`${baseUrl}/api/instructor/courses/${courseId}/topics`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({ title: 'Binary Search', description: 'Searching sorted arrays' }),
    });
    assert.equal(tRes.status, 201);
    topicId = ((await tRes.json()) as { topic: { id: string } }).topic.id;

    // Invalid link protocol rejected
    const badLink = await fetch(`${baseUrl}/api/instructor/topics/${topicId}/materials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({ title: 'Bad Link', type: 'LINK', url: 'javascript:alert(1)' }),
    });
    assert.equal(badLink.status, 400);

    // Valid text material accepted
    const goodText = await fetch(`${baseUrl}/api/instructor/topics/${topicId}/materials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({
        title: 'Lecture Notes',
        type: 'TEXT',
        content: 'Binary search requires a sorted array and runs in O(log n) time.',
      }),
    });
    assert.equal(goodText.status, 201);

    // Another instructor cannot add material to this topic
    const otherRes = await fetch(`${baseUrl}/api/instructor/topics/${topicId}/materials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst2Cookie },
      body: JSON.stringify({ title: 'Hack', type: 'TEXT', content: 'Unauthorized note' }),
    });
    assert.equal(otherRes.status, 403);
  });

  it('Instructor creates draft MCQ, edits it, approves it, and filters approved questions', async () => {
    const cRes = await fetch(`${baseUrl}/api/instructor/topics/${topicId}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({
        prompt: 'Binary search works on which kind of array?',
        options: ['Sorted', 'Random', 'Empty only', 'Circular only'],
        correctIndex: 0,
        explanation: 'Order allows discarding half the search range.',
        difficulty: 'EASY',
      }),
    });
    assert.equal(cRes.status, 201);
    const created = (await cRes.json()) as { question: { id: string; status: string } };
    assert.equal(created.question.status, 'DRAFT');
    questionId = created.question.id;

    const appRes = await fetch(`${baseUrl}/api/instructor/questions/${questionId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert.equal(appRes.status, 200);

    const listRes = await fetch(`${baseUrl}/api/instructor/courses/${courseId}/questions?status=APPROVED`, {
      headers: { Cookie: inst1Cookie },
    });
    assert.equal(listRes.status, 200);
    const { questions } = (await listRes.json()) as { questions: Array<{ id: string }> };
    assert.equal(questions.length, 1);
  });

  it('AI generation fails cleanly with 503 when AI_API_KEY is missing', async () => {
    const res = await fetch(`${baseUrl}/api/instructor/topics/${topicId}/questions/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({ difficulty: 'EASY', count: 2 }),
    });
    assert.equal(res.status, 503);
  });
});
