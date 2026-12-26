import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import type { AppDb } from './db/client.ts';
import { authSchema } from './db/schema.ts';

export function createAuth(appDb: AppDb) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error('BETTER_AUTH_SECRET is required');
  const trustedOrigins = (process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return betterAuth({
    secret,
    baseURL: process.env.BETTER_AUTH_URL ?? 'http://127.0.0.1:3001',
    basePath: '/api/auth',
    database: drizzleAdapter(appDb.db, { provider: 'sqlite', schema: authSchema }),
    emailAndPassword: { enabled: true },
    ...(trustedOrigins.length > 0 ? { trustedOrigins } : {}),
  });
}

export type Auth = ReturnType<typeof createAuth>;
