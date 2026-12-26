import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/server/app';
import { prisma } from '../src/server/lib/prisma';

const testEmail = 'phase1-test@example.com';
const signupEmail = 'phase1-signup@example.com';
const testPassword = 'TestPassword123!';

let server: http.Server;
let baseUrl: string;
let cookieHeader = '';

before(async () => {
  await prisma.user.deleteMany({ where: { email: { in: [testEmail, signupEmail] } } });

  const passwordHash = await bcrypt.hash(testPassword, 10);
  await prisma.user.create({
    data: {
      name: 'Phase 1 Test Student',
      email: testEmail,
      passwordHash,
      role: 'STUDENT',
      isActive: true,
    },
  });

  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  await prisma.user.deleteMany({ where: { email: { in: [testEmail, signupEmail] } } });
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
});

describe('Phase 1: Auth & Health', () => {
  it('GET /api/health returns ok and database connected', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { status: string; database: string };
    assert.equal(body.status, 'ok');
    assert.equal(body.database, 'connected');
  });

  it('POST /api/auth/signup creates STUDENT even if role is spoofed and hashes password', async () => {
    const res = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Phase 1 Signup User',
        email: signupEmail,
        password: testPassword,
        role: 'ADMIN',
      }),
    });
    assert.equal(res.status, 201);
    const setCookie = res.headers.get('set-cookie') || '';
    assert.match(setCookie, /HttpOnly/i);
    const body = (await res.json()) as { user: { email: string; role: string; passwordHash?: string } };
    assert.equal(body.user.email, signupEmail);
    assert.equal(body.user.role, 'STUDENT');
    assert.equal(body.user.passwordHash, undefined);

    const dbUser = await prisma.user.findUnique({ where: { email: signupEmail } });
    assert.ok(dbUser);
    assert.equal(dbUser.role, 'STUDENT');
    assert.notEqual(dbUser.passwordHash, testPassword);
    assert.equal(await bcrypt.compare(testPassword, dbUser.passwordHash), true);
  });

  it('POST /api/auth/signup rejects duplicate email', async () => {
    const res = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Duplicate User',
        email: signupEmail,
        password: testPassword,
      }),
    });
    assert.equal(res.status, 409);
  });

  it('GET /api/auth/me rejects unauthenticated requests', async () => {
    const res = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(res.status, 401);
  });

  it('POST /api/auth/login rejects wrong password', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: 'wrong' }),
    });
    assert.equal(res.status, 401);
  });

  it('POST /api/auth/login rejects role mismatch when expectedRole is specified', async () => {
    const mismatchRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: testPassword, expectedRole: 'INSTRUCTOR' }),
    });
    assert.equal(mismatchRes.status, 403);
    assert.equal(mismatchRes.headers.get('set-cookie'), null);
    const body = (await mismatchRes.json()) as { code: string };
    assert.equal(body.code, 'ROLE_MISMATCH');

    const matchRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: testPassword, expectedRole: 'STUDENT' }),
    });
    assert.equal(matchRes.status, 200);
  });

  it('POST /api/auth/login sets httpOnly cookie and returns user', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: testPassword }),
    });
    assert.equal(res.status, 200);
    const setCookie = res.headers.get('set-cookie') || '';
    assert.match(setCookie, /HttpOnly/i);
    cookieHeader = setCookie.split(';')[0];

    const body = (await res.json()) as { user: { email: string; role: string } };
    assert.equal(body.user.email, testEmail);
    assert.equal(body.user.role, 'STUDENT');
  });

  it('GET /api/auth/me returns logged-in user with cookie', async () => {
    const res = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { user: { email: string; role: string } };
    assert.equal(body.user.email, testEmail);
    assert.equal(body.user.role, 'STUDENT');
  });

  it('POST /api/admin/users rejects non-admin creating INSTRUCTOR or ADMIN', async () => {
    for (const role of ['INSTRUCTOR', 'ADMIN']) {
      const res = await fetch(`${baseUrl}/api/admin/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
        body: JSON.stringify({
          name: `Unauthorized ${role}`,
          email: `unauth-${role.toLowerCase()}@example.com`,
          password: testPassword,
          role,
        }),
      });
      assert.equal(res.status, 403);
    }
  });

  it('POST /api/auth/logout clears cookie', async () => {
    const res = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookieHeader },
    });
    assert.equal(res.status, 200);
    const setCookie = res.headers.get('set-cookie') || '';
    assert.match(setCookie, /slpa_token=;/);
  });

  it('POST /api/auth/forgot-password returns generic 200 for unknown email without leaking token', async () => {
    const res = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'does-not-exist@example.com' }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { ok: boolean; devResetUrl?: string };
    assert.equal(body.ok, true);
    assert.equal(body.devResetUrl, undefined);
  });

  it('Forgot & reset password updates password and invalidates reused token', async () => {
    const forgotRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail }),
    });
    assert.equal(forgotRes.status, 200);
    const forgotBody = (await forgotRes.json()) as { devResetUrl?: string };
    assert.ok(forgotBody.devResetUrl, 'Expected devResetUrl in development mode');

    const token = new URL(forgotBody.devResetUrl).searchParams.get('token') || '';
    assert.ok(token.length >= 32);

    const newPassword = 'NewPassword456!';
    const resetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password: newPassword }),
    });
    assert.equal(resetRes.status, 200);

    // Reusing token fails
    const reuseRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password: 'AnotherPassword789!' }),
    });
    assert.equal(reuseRes.status, 400);

    // Old password rejected, new password accepted
    const oldLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: testPassword }),
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: newPassword }),
    });
    assert.equal(newLogin.status, 200);
  });
});
