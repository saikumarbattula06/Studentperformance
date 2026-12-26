import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/server/app';
import { prisma } from '../src/server/lib/prisma';

const prefix = 'p2test';
const pass = 'Password123!';

let server: http.Server;
let baseUrl: string;
let adminCookie = '';
let inst1Cookie = '';
let inst2Cookie = '';
let studentCookie = '';

let inst1Id = '';
let inst2Id = '';
let studentId = '';
let course1Id = '';
let course2Id = '';

async function loginAs(email: string, password = pass) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  return (res.headers.get('set-cookie') || '').split(';')[0];
}

before(async () => {
  await prisma.course.deleteMany({ where: { code: { startsWith: 'P2TEST' } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });

  const hash = await bcrypt.hash(pass, 10);
  await prisma.user.upsert({
    where: { email: `${prefix}-admin@example.com` },
    update: { passwordHash: hash, role: 'ADMIN', isActive: true },
    create: { name: 'P2 Admin', email: `${prefix}-admin@example.com`, passwordHash: hash, role: 'ADMIN' },
  });

  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  adminCookie = await loginAs(`${prefix}-admin@example.com`);
});

after(async () => {
  await prisma.course.deleteMany({ where: { code: { startsWith: 'P2TEST' } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
});

describe('Phase 2: Admin, Course Ownership & Enrollments', () => {
  it('Admin creates two instructors and a student', async () => {
    const create = async (name: string, email: string, role: string) => {
      const res = await fetch(`${baseUrl}/api/admin/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ name, email, password: pass, role }),
      });
      assert.equal(res.status, 201);
      return ((await res.json()) as { user: { id: string } }).user.id;
    };

    inst1Id = await create('Inst One', `${prefix}-inst1@example.com`, 'INSTRUCTOR');
    inst2Id = await create('Inst Two', `${prefix}-inst2@example.com`, 'INSTRUCTOR');
    studentId = await create('Stud One', `${prefix}-stud1@example.com`, 'STUDENT');

    inst1Cookie = await loginAs(`${prefix}-inst1@example.com`);
    inst2Cookie = await loginAs(`${prefix}-inst2@example.com`);
    studentCookie = await loginAs(`${prefix}-stud1@example.com`);
  });

  it('Non-admins are forbidden from admin routes', async () => {
    const r1 = await fetch(`${baseUrl}/api/admin/users`, { headers: { Cookie: studentCookie } });
    assert.equal(r1.status, 403);
    const r2 = await fetch(`${baseUrl}/api/admin/courses`, { headers: { Cookie: inst1Cookie } });
    assert.equal(r2.status, 403);
  });

  it('Admin creates courses, assigns instructors, and enrolls student in course 1 only', async () => {
    const c1 = await fetch(`${baseUrl}/api/admin/courses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ code: 'P2TEST1', title: 'Course One', instructorId: inst1Id }),
    });
    assert.equal(c1.status, 201);
    course1Id = ((await c1.json()) as { course: { id: string } }).course.id;

    const c2 = await fetch(`${baseUrl}/api/admin/courses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ code: 'P2TEST2', title: 'Course Two', instructorId: inst2Id }),
    });
    assert.equal(c2.status, 201);
    course2Id = ((await c2.json()) as { course: { id: string } }).course.id;

    const enr = await fetch(`${baseUrl}/api/admin/courses/${course1Id}/enrollments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ studentId }),
    });
    assert.equal(enr.status, 201);

    // Duplicate enrollment rejected with 409
    const dup = await fetch(`${baseUrl}/api/admin/courses/${course1Id}/enrollments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ studentId }),
    });
    assert.equal(dup.status, 409);

    // Non-student cannot be enrolled; non-instructor cannot be assigned
    const badEnr = await fetch(`${baseUrl}/api/admin/courses/${course1Id}/enrollments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ studentId: inst1Id }),
    });
    assert.equal(badEnr.status, 400);

    const badInst = await fetch(`${baseUrl}/api/admin/courses/${course1Id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ instructorId: studentId }),
    });
    assert.equal(badInst.status, 400);
  });

  it('Admin can search/filter/edit users and edit courses', async () => {
    const searchRes = await fetch(`${baseUrl}/api/admin/users?role=INSTRUCTOR&status=active&search=Inst%20One`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(searchRes.status, 200);
    const { users } = (await searchRes.json()) as { users: Array<{ id: string }> };
    assert.deepEqual(users.map((u) => u.id), [inst1Id]);

    const editUserRes = await fetch(`${baseUrl}/api/admin/users/${studentId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ name: 'Stud One Updated' }),
    });
    assert.equal(editUserRes.status, 200);
    const editedUser = (await editUserRes.json()) as { user: { name: string } };
    assert.equal(editedUser.user.name, 'Stud One Updated');

    const editCourseRes = await fetch(`${baseUrl}/api/admin/courses/${course1Id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ title: 'Course One Updated' }),
    });
    assert.equal(editCourseRes.status, 200);
    const editedCourse = (await editCourseRes.json()) as { course: { title: string } };
    assert.equal(editedCourse.course.title, 'Course One Updated');

    // Admin cannot deactivate or demote themselves
    const meRes = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: adminCookie } });
    const myId = ((await meRes.json()) as { user: { id: string } }).user.id;
    const selfDeact = await fetch(`${baseUrl}/api/admin/users/${myId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(selfDeact.status, 400);
    const selfDemote = await fetch(`${baseUrl}/api/admin/users/${myId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ role: 'STUDENT' }),
    });
    assert.equal(selfDemote.status, 400);
  });

  it('Instructor sees only their course and gets 403 on another instructor course', async () => {
    const listRes = await fetch(`${baseUrl}/api/instructor/courses`, { headers: { Cookie: inst1Cookie } });
    assert.equal(listRes.status, 200);
    const { courses } = (await listRes.json()) as { courses: Array<{ id: string }> };
    assert.deepEqual(courses.map((c) => c.id), [course1Id]);

    const otherRes = await fetch(`${baseUrl}/api/instructor/courses/${course2Id}`, {
      headers: { Cookie: inst1Cookie },
    });
    assert.equal(otherRes.status, 403);
  });

  it('Student sees only enrolled course and gets 403 on unenrolled course', async () => {
    const listRes = await fetch(`${baseUrl}/api/student/courses`, { headers: { Cookie: studentCookie } });
    assert.equal(listRes.status, 200);
    const { courses } = (await listRes.json()) as { courses: Array<{ id: string }> };
    assert.deepEqual(courses.map((c) => c.id), [course1Id]);

    const otherRes = await fetch(`${baseUrl}/api/student/courses/${course2Id}`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(otherRes.status, 403);
  });

  it('Deactivated user cannot access /api/auth/me or log in, and cookie is cleared', async () => {
    const patch = await fetch(`${baseUrl}/api/admin/users/${inst2Id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(patch.status, 200);

    const meRes = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: inst2Cookie } });
    assert.equal(meRes.status, 403);
    assert.match(meRes.headers.get('set-cookie') || '', /slpa_token=;/);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `${prefix}-inst2@example.com`, password: pass }),
    });
    assert.equal(loginRes.status, 403);

    // Deactivated instructor cannot be newly assigned to a course
    const assignDeact = await fetch(`${baseUrl}/api/admin/courses/${course1Id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ instructorId: inst2Id }),
    });
    assert.equal(assignDeact.status, 400);

    // Existing deactivated instructor on course2 can still be kept unchanged when editing title
    const keepDeact = await fetch(`${baseUrl}/api/admin/courses/${course2Id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ title: 'Course Two Edited', instructorId: inst2Id }),
    });
    assert.equal(keepDeact.status, 200);
  });

  it('Removing enrollment revokes student access immediately', async () => {
    const del = await fetch(`${baseUrl}/api/admin/courses/${course1Id}/enrollments/${studentId}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie },
    });
    assert.equal(del.status, 200);

    const afterRes = await fetch(`${baseUrl}/api/student/courses/${course1Id}`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(afterRes.status, 403);
  });

  it('Only Admin can delete a course, cascading assessments/questions safely and logging audit event', async () => {
    // Non-admin blocked
    const sDel = await fetch(`${baseUrl}/api/admin/courses/${course2Id}`, {
      method: 'DELETE',
      headers: { Cookie: studentCookie },
    });
    assert.equal(sDel.status, 403);
    const iDel = await fetch(`${baseUrl}/api/admin/courses/${course2Id}`, {
      method: 'DELETE',
      headers: { Cookie: inst1Cookie },
    });
    assert.equal(iDel.status, 403);

    // Attach a topic + question + published assessment to course1 to verify AssessmentQuestion FK cleanup
    const topic = await prisma.topic.create({ data: { courseId: course1Id, title: 'Delete Test Topic' } });
    const question = await prisma.question.create({
      data: {
        topicId: topic.id,
        createdById: inst1Id,
        prompt: 'Will this delete cleanly?',
        options: ['Yes', 'No', 'Maybe', 'Unknown'],
        correctIndex: 0,
        status: 'APPROVED',
      },
    });
    const assessment = await prisma.assessment.create({
      data: {
        courseId: course1Id,
        title: 'Published Released Exam',
        durationMinutes: 10,
        passingMarks: 1,
        isPublished: true,
        resultsReleased: true,
      },
    });
    await prisma.assessmentQuestion.create({
      data: { assessmentId: assessment.id, questionId: question.id, marks: 1, orderIndex: 0 },
    });

    const delRes = await fetch(`${baseUrl}/api/admin/courses/${course1Id}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie },
    });
    assert.equal(delRes.status, 200);
    const delBody = (await delRes.json()) as { ok: boolean; deletedCourse: { id: string } };
    assert.equal(delBody.ok, true);
    assert.equal(delBody.deletedCourse.id, course1Id);

    const checkCourse = await prisma.course.findUnique({ where: { id: course1Id } });
    assert.equal(checkCourse, null);

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'COURSE_DELETED', entityId: course1Id },
    });
    assert.ok(audit, 'Expected COURSE_DELETED audit log entry');
  });
});
