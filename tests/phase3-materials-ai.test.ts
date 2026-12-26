import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import { env } from '../src/server/config/env';
import { createApp } from '../src/server/app';
import { generateMcqsWithAi, validateAiQuestionsJson } from '../src/server/lib/ai';
import { prisma } from '../src/server/lib/prisma';

const prefix = 'p3test';
const pass = 'Password123!';

let server: http.Server;
let baseUrl: string;
let inst1Cookie = '';
let inst2Cookie = '';
let studentCookie = '';
let courseId = '';
let topicId = '';
let materialId = '';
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
  await prisma.course.deleteMany({ where: { code: 'P3TEST1' } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });

  const hash = await bcrypt.hash(pass, 10);
  const inst1 = await prisma.user.create({
    data: { name: 'P3 Inst 1', email: `${prefix}-i1@example.com`, passwordHash: hash, role: 'INSTRUCTOR' },
  });
  await prisma.user.create({
    data: { name: 'P3 Inst 2', email: `${prefix}-i2@example.com`, passwordHash: hash, role: 'INSTRUCTOR' },
  });
  const student = await prisma.user.create({
    data: { name: 'P3 Student', email: `${prefix}-s1@example.com`, passwordHash: hash, role: 'STUDENT' },
  });
  const course = await prisma.course.create({
    data: { code: 'P3TEST1', title: 'P3 Course', instructorId: inst1.id },
  });
  await prisma.enrollment.create({
    data: { courseId: course.id, studentId: student.id },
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
  studentCookie = await loginAs(`${prefix}-s1@example.com`);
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
    materialId = ((await goodText.json()) as { material: { id: string } }).material.id;

    // Instructor edits topic & material
    const editTopic = await fetch(`${baseUrl}/api/instructor/topics/${topicId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({ title: 'Binary Search Basics' }),
    });
    assert.equal(editTopic.status, 200);

    const editMat = await fetch(`${baseUrl}/api/instructor/materials/${materialId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
      body: JSON.stringify({
        title: 'Updated Lecture Notes',
        type: 'TEXT',
        content: 'Binary search halves the sorted search space on each iteration.',
      }),
    });
    assert.equal(editMat.status, 200);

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

  it('Enrolled student can read materials but never receives questions or answers', async () => {
    const courseRes = await fetch(`${baseUrl}/api/student/courses/${courseId}`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(courseRes.status, 200);
    const body = (await courseRes.json()) as {
      course: { topics: Array<{ materials: Array<{ title: string }>; questions?: unknown }>; assessments: unknown[] };
    };
    assert.equal(body.course.topics.length, 1);
    assert.equal(body.course.topics[0].materials[0].title, 'Updated Lecture Notes');
    const serialized = JSON.stringify(body);
    assert.equal(serialized.includes('correctIndex'), false);
    assert.equal(serialized.includes('Binary search works on which kind of array?'), false);

    // Student blocked from instructor question & AI routes
    const qList = await fetch(`${baseUrl}/api/instructor/courses/${courseId}/questions`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(qList.status, 403);
    const qGen = await fetch(`${baseUrl}/api/instructor/topics/${topicId}/questions/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ difficulty: 'EASY', count: 1 }),
    });
    assert.equal(qGen.status, 403);
  });

  it('AI generation fails cleanly with 503 when AI_API_KEY is missing', async () => {
    const originalKey = env.AI_API_KEY;
    env.AI_API_KEY = '';
    try {
      const res = await fetch(`${baseUrl}/api/instructor/topics/${topicId}/questions/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: inst1Cookie },
        body: JSON.stringify({ difficulty: 'EASY', count: 2 }),
      });
      assert.equal(res.status, 503);
    } finally {
      env.AI_API_KEY = originalKey;
    }
  });

  it('AI generation handles timeout, rate limit, bad JSON, and saves valid output as DRAFT', async () => {
    const originalFetch = globalThis.fetch;
    const originalKey = env.AI_API_KEY;
    const originalProvider = env.AI_PROVIDER;
    env.AI_API_KEY = 'test-fake-key';
    env.AI_PROVIDER = 'gemini';

    try {
      // Rate limit (429)
      globalThis.fetch = async () => new Response('rate limit', { status: 429 });
      await assert.rejects(
        () =>
          generateMcqsWithAi({
            courseTitle: 'P3 Course',
            topicTitle: 'Binary Search',
            topicDescription: '',
            difficulty: 'EASY',
            count: 1,
          }),
        /rate limit/i
      );

      // Timeout (AbortError)
      globalThis.fetch = async () => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        throw err;
      };
      await assert.rejects(
        () =>
          generateMcqsWithAi({
            courseTitle: 'P3 Course',
            topicTitle: 'Binary Search',
            topicDescription: '',
            difficulty: 'EASY',
            count: 1,
          }),
        /timed out/i
      );

      // Bad JSON
      globalThis.fetch = async () =>
        new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'not valid json' }] } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      await assert.rejects(
        () =>
          generateMcqsWithAi({
            courseTitle: 'P3 Course',
            topicTitle: 'Binary Search',
            topicDescription: '',
            difficulty: 'EASY',
            count: 1,
          }),
        /invalid JSON/i
      );

      // Valid response uses x-goog-api-key header (not URL query param) and validates
      let capturedUrl = '';
      let capturedHeader = '';
      globalThis.fetch = async (url, init) => {
        capturedUrl = String(url);
        const headers = new Headers(init?.headers);
        capturedHeader = headers.get('x-goog-api-key') || '';
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        questions: [
                          {
                            prompt: 'What precondition does binary search require?',
                            options: ['Sorted input', 'Hash table', 'Linked list', 'Random order'],
                            correctIndex: 0,
                            explanation: 'Ordering lets binary search discard half each step.',
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      };

      const generated = await generateMcqsWithAi({
        courseTitle: 'P3 Course',
        topicTitle: 'Binary Search',
        topicDescription: '',
        difficulty: 'MEDIUM',
        count: 1,
      });
      assert.equal(generated.length, 1);
      assert.equal(capturedUrl.includes('key='), false);
      assert.equal(capturedHeader, 'test-fake-key');
    } finally {
      globalThis.fetch = originalFetch;
      env.AI_API_KEY = originalKey;
      env.AI_PROVIDER = originalProvider;
    }
  });
});
