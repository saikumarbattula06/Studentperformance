import { createAuthClient } from '@neon/auth';
import { BetterAuthVanillaAdapter } from '@neon/auth/vanilla/adapters';

function createCookieJar() {
  const cookies = new Map();

  return {
    getHeader() {
      return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    },
    setFromResponse(response) {
      const setCookies =
        typeof response.headers.getSetCookie === 'function'
          ? response.headers.getSetCookie()
          : [];
      for (const header of setCookies) {
        const [pair, ...attrs] = header.split(';');
        const eqIdx = pair.indexOf('=');
        if (eqIdx === -1) continue;
        const name = pair.slice(0, eqIdx).trim();
        const value = pair.slice(eqIdx + 1).trim();
        const isExpired = attrs.some((a) => /^max-age=0$/i.test(a.trim()));
        if (!value || isExpired) {
          cookies.delete(name);
        } else {
          cookies.set(name, value);
        }
      }
    },
  };
}

export function createNeonAuthClient({
  baseUrl = process.env.NEON_AUTH_BASE_URL,
  origin = process.env.NEON_AUTH_ORIGIN || 'http://localhost:3000',
} = {}) {
  if (!baseUrl) {
    throw new Error('NEON_AUTH_BASE_URL is not set. Run `neon deploy` or load .env.local.');
  }

  const jar = createCookieJar();

  const authClient = createAuthClient(baseUrl, {
    adapter: BetterAuthVanillaAdapter({
      fetchOptions: {
        headers: { Origin: origin },
        onRequest(ctx) {
          const cookieHeader = jar.getHeader();
          if (cookieHeader) {
            ctx.headers.set('cookie', cookieHeader);
          }
          ctx.headers.set('origin', origin);
        },
        onResponse(ctx) {
          jar.setFromResponse(ctx.response);
        },
      },
    }),
  });

  return {
    authClient,
    async signUpWithEmail({ name, email, password }) {
      return authClient.signUp.email({ name, email, password });
    },
    async signInWithEmail({ email, password }) {
      return authClient.signIn.email({ email, password });
    },
    async getCurrentUser() {
      const result = await authClient.getSession();
      if (result.error) {
        return { user: null, error: result.error };
      }
      return { user: result.data?.user ?? null, error: null };
    },
    async signOut() {
      return authClient.signOut();
    },
  };
}
