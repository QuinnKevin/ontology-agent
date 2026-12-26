import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDb, type AppDb } from '../src/db/client.ts';
import { migrate } from '../src/db/migrate.ts';
import { createAuth } from '../src/auth.ts';
import { seedDev } from '../src/db/seed-dev.ts';

describe('seed-dev', () => {
  let appDb: AppDb;
  beforeAll(() => {
    process.env.BETTER_AUTH_SECRET = 'test-secret-0123456789abcdef0123456789abcdef';
    appDb = openDb(':memory:');
    migrate(appDb);
  });
  afterAll(() => appDb.sqlite.close());

  it('seeds roles, 2 users, ontology, sample rows and a sales grant; running twice is idempotent', async () => {
    const auth = createAuth(appDb);
    await seedDev(appDb, auth);
    await seedDev(appDb, auth);

    const count = (table: string) => (appDb.sqlite.prepare('SELECT COUNT(*) AS n FROM ' + table).get() as { n: number }).n;
    expect(count('app_roles')).toBe(4);
    expect(count('user')).toBe(2);
    expect(count('app_user_roles')).toBe(2);
    expect(count('app_ontology_versions')).toBe(1);
    expect(count('app_instances')).toBe(7);
    expect(count('app_object_grants')).toBe(1);

    const admin = appDb.sqlite.prepare("SELECT id FROM user WHERE email = 'admin@local.test'").get() as { id: string };
    const sales = appDb.sqlite.prepare("SELECT id FROM user WHERE email = 'sales@local.test'").get() as { id: string };
    const roleOf = (id: string) => (appDb.sqlite.prepare('SELECT r.name AS name FROM app_user_roles ur JOIN app_roles r ON r.id = ur.role_id WHERE ur.user_id = ?').get(id) as { name: string } | undefined)?.name;
    expect(roleOf(admin.id)).toBe('admin');
    expect(roleOf(sales.id)).toBe('sales');
  });
});
