import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDb, type AppDb } from '../src/db/client.ts';
import { migrate } from '../src/db/migrate.ts';
import { createAuth } from '../src/auth.ts';
import { buildApp } from '../src/app.ts';
import { appRoles, appUserRoles } from '../src/db/schema.ts';

const COOKIE_OF = (res: { headers: Record<string, unknown> }): string => {
  const raw = res.headers['set-cookie'];
  const value = Array.isArray(raw) ? raw[0] : String(raw ?? '');
  return value.split(';')[0] ?? '';
};

describe('better-auth: signup, session, /api/me', () => {
  let appDb: AppDb;
  let app: ReturnType<typeof buildApp>;

  beforeAll(async () => {
    process.env.BETTER_AUTH_SECRET = 'test-secret-0123456789abcdef0123456789abcdef';
    appDb = openDb(':memory:');
    migrate(appDb);
    const auth = createAuth(appDb);
    app = buildApp({ db: appDb, auth });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    appDb.sqlite.close();
  });

  it('GET /api/me is 401 without a session cookie', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/me' });
    expect(res.statusCode).toBe(401);
  });

  it('sign up sets a cookie; /api/me returns the user with role null', async () => {
    const signup = await app.inject({
      method: 'POST', url: '/api/auth/sign-up/email',
      payload: { name: '张三', email: 'zhang@example.com', password: 'password123' },
    });
    expect(signup.statusCode).toBe(200);
    expect(signup.headers['set-cookie']).toBeTruthy();
    const cookie = COOKIE_OF(signup);
    expect(cookie).toContain('=');
    const me = await app.inject({ method: "GET", url: "/api/me", headers: { cookie } });
    expect(me.statusCode).toBe(200);
    const body = me.json();
    expect(body.email).toBe('zhang@example.com');
    expect(body.name).toBe('张三');
    expect(body.role).toBeNull();
  });

  it('sign in issues a working cookie for the existing user', async () => {
    const login = await app.inject({
      method: 'POST', url: '/api/auth/sign-in/email',
      payload: { email: 'zhang@example.com', password: 'password123' },
    });
    expect(login.statusCode).toBe(200);
    const cookie = COOKIE_OF(login);
    const me = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json().email).toBe('zhang@example.com');
  });

  it('returns the assigned role once the user has one', async () => {
    const me = await appDb.db.select().from(appUserRoles).get();
    if (!me) {
      appDb.sqlite.prepare("INSERT INTO app_roles (id, name, label) VALUES ('role-sales', 'sales', '业务员')").run();
      const u = appDb.sqlite.prepare("SELECT id FROM user WHERE email = 'zhang@example.com'").get() as { id: string };
      appDb.sqlite.prepare("INSERT INTO app_user_roles (user_id, role_id) VALUES (?, 'role-sales')").run(u.id);
    }
    const login = await app.inject({ method: 'POST', url: '/api/auth/sign-in/email', payload: { email: 'zhang@example.com', password: 'password123' } });
    const cookie = COOKIE_OF(login);
    const res = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json().role).toEqual({ name: 'sales', label: '业务员' });
  });
});
