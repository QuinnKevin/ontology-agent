import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { openDb, type AppDb } from '../src/db/client.ts';
import { migrate } from '../src/db/migrate.ts';
import { ensureRoles } from '../src/auth/roles.ts';
import { createAuth } from '../src/auth.ts';
import { buildApp } from '../src/app.ts';
import { appUserRoles, user as userTable } from '../src/db/schema.ts';

const cookieOf = (headers: Record<string, unknown>): string => {
  const raw = headers['set-cookie'];
  const value = Array.isArray(raw) ? raw[0] : String(raw ?? '');
  return value.split(';')[0] ?? '';
};

async function signUp(app: ReturnType<typeof buildApp>, email: string, name: string) {
  const res = await app.inject({
    method: 'POST', url: '/api/auth/sign-up/email',
    payload: { email, name, password: 'password123' },
  });
  expect(res.statusCode).toBe(200);
  return { cookie: cookieOf(res.headers as Record<string, unknown>), id: res.json().user.id as string };
}

describe('admin user + role management', () => {
  let appDb: AppDb;
  let app: ReturnType<typeof buildApp>;
  let admin: { id: string; cookie: string };
  let sales: { id: string; cookie: string };

  beforeAll(async () => {
    process.env.BETTER_AUTH_SECRET = 'test-secret-0123456789abcdef0123456789abcdef';
    appDb = openDb(':memory:');
    migrate(appDb);
    ensureRoles(appDb);
    app = buildApp({ db: appDb, auth: createAuth(appDb) });
    await app.ready();

    admin = await signUp(app, 'admin@example.com', '管理员');
    sales = await signUp(app, 'sales@example.com', '业务员甲');
    appDb.sqlite.prepare("INSERT INTO app_user_roles (user_id, role_id) VALUES (?, 'role-admin')").run(admin.id);
  });

  afterAll(async () => {
    await app.close();
    appDb.sqlite.close();
  });

  it('requires a session and the admin role', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/admin/users' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/admin/users', headers: { cookie: sales.cookie } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'PUT', url: `/api/admin/users/${sales.id}/role`, headers: { cookie: sales.cookie }, payload: { roleName: 'admin' } })).statusCode).toBe(403);
  });

  it('admin lists all users with their current role', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/admin/users', headers: { cookie: admin.cookie } });
    expect(res.statusCode).toBe(200);
    const users = res.json().users as { id: string; email: string; role: { name: string; label: string } | null }[];
    expect(users.find((u) => u.email === 'admin@example.com')?.role).toEqual({ name: 'admin', label: '本体管理员' });
    expect(users.find((u) => u.email === 'sales@example.com')?.role).toBeNull();
  });

  it('admin assigns a role; the user gets it; an unknown role is 400; an unknown user is 404', async () => {
    const ok = await app.inject({
      method: 'PUT', url: `/api/admin/users/${sales.id}/role`,
      headers: { cookie: admin.cookie }, payload: { roleName: 'sales' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().role).toEqual({ name: 'sales', label: '业务员' });
    const me = await app.inject({
      method: 'GET', url: '/api/me', headers: { cookie: sales.cookie },
    });
    expect(me.json().role).toEqual({ name: 'sales', label: '业务员' });
    const badRole = await app.inject({
      method: 'PUT', url: `/api/admin/users/${sales.id}/role`,
      headers: { cookie: admin.cookie }, payload: { roleName: 'nope' },
    });
    expect(badRole.statusCode).toBe(400);
    const missing = await app.inject({
      method: 'PUT', url: '/api/admin/users/no-such-user/role',
      headers: { cookie: admin.cookie }, payload: { roleName: 'sales' },
    });
    expect(missing.statusCode).toBe(404);
  });

  it('admin cannot change their own role', async () => {
    const res = await app.inject({
      method: 'PUT', url: `/api/admin/users/${admin.id}/role`,
      headers: { cookie: admin.cookie }, payload: { roleName: 'sales' },
    });
    expect(res.statusCode).toBe(403);
    const row = appDb.db.select().from(appUserRoles).where(eq(appUserRoles.userId, admin.id)).get();
    expect(row?.roleId).toBe('role-admin');
    const u = appDb.db.select({ email: userTable.email }).from(userTable).where(eq(userTable.id, admin.id)).get();
    expect(u?.email).toBe('admin@example.com');
  });
});
