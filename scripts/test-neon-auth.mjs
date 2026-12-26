import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createNeonAuthClient } from '../neon-auth-client.mjs';

const email = `neon-auth-test-${Date.now()}@example.com`;
const name = 'Neon Auth Test User';
// Runtime-generated password; never hardcoded or printed.
const password = crypto.randomBytes(16).toString('base64url');

const auth = createNeonAuthClient();

console.log('1) Signing up test user via Neon Managed Better Auth...');
const signUpResult = await auth.signUpWithEmail({ name, email, password });
if (signUpResult.error) {
  console.error('Sign-up failed:', signUpResult.error.message || signUpResult.error.statusText || signUpResult.error);
  process.exit(1);
}
assert.ok(signUpResult.data?.user?.id, 'Expected created user ID from sign-up');
console.log('   Signed up user:', {
  id: signUpResult.data.user.id,
  name: signUpResult.data.user.name,
  email: signUpResult.data.user.email,
  emailVerified: signUpResult.data.user.emailVerified,
});

console.log('2) Reading current user back via getSession()...');
const current = await auth.getCurrentUser();
if (current.error) {
  console.error('getSession failed:', current.error.message || current.error.statusText || current.error);
  process.exit(1);
}
assert.ok(current.user, 'Expected active session user from getSession()');
assert.equal(current.user.id, signUpResult.data.user.id);
assert.equal(current.user.email, email);
console.log('   Current user verified:', {
  id: current.user.id,
  name: current.user.name,
  email: current.user.email,
  emailVerified: current.user.emailVerified,
});

console.log('3) Signing out and confirming session is cleared...');
const signOutResult = await auth.signOut();
if (signOutResult?.error) {
  console.error('Sign-out failed:', signOutResult.error.message || signOutResult.error);
  process.exit(1);
}
const afterSignOut = await auth.getCurrentUser();
assert.equal(afterSignOut.user, null, 'Expected no user after sign-out');
console.log('   Sign-out confirmed: current user is null.');
console.log('SUCCESS: Neon Managed Better Auth email sign-up and session round-trip verified.');
