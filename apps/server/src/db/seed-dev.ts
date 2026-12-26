import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openDb, type AppDb } from './client.ts';
import { migrate } from './migrate.ts';
import { createAuth, type Auth } from '../auth.ts';
import { ensureRoles } from '../auth/roles.ts';
import { saveOntologyVersion, type OntologyDef } from '../ontology/repository.ts';

const SEED_ONTOLOGY = JSON.parse(readFileSync(new URL('../../test/fixtures/mini-ontology.json', import.meta.url), 'utf8')) as OntologyDef;
export const DEV_PASSWORD_DEFAULT = 'dev-password-123';

const TABLES_TO_CLEAR = [
  'app_action_grants', 'app_object_grants', 'app_user_roles', 'app_roles',
  'app_instances', 'app_ontology_versions',
  'session', 'account', 'verification', 'user',
];

export function clearDevDatabase(appDb: AppDb): void {
  for (const table of TABLES_TO_CLEAR) appDb.sqlite.prepare(`DELETE FROM "${table}"`).run();
}

export async function seedDev(appDb: AppDb, auth: Auth): Promise<{ adminId: string; salesId: string }> {
  clearDevDatabase(appDb);
  ensureRoles(appDb);
  saveOntologyVersion(appDb, SEED_ONTOLOGY, { version: 1, createdBy: null });

  const put = (objectType: string, id: string, props: Record<string, unknown>): void => {
    appDb.sqlite.prepare('INSERT INTO app_instances (object_type, id, props, version, updated_at) VALUES (?, ?, ?, 1, ?)').run(objectType, id, JSON.stringify(props), Date.now());
  };
  put('order', 'ORD-001', { order_no: 'SO-001', customer_id: 'C-1', owner: '李四', total_amount_usd: '100.00', cost_usd: '60.00' });
  put('order', 'ORD-002', { order_no: 'SO-002', customer_id: 'C-1', owner: '王强', total_amount_usd: '200.00', cost_usd: '120.00' });
  put('order', 'ORD-003', { order_no: 'SO-003', customer_id: 'C-2', owner: '王强', total_amount_usd: '300.00', cost_usd: '180.00' });
  put('order', 'ORD-004', { order_no: 'SO-004', customer_id: 'C-2', owner: '李四', total_amount_usd: '400.00', cost_usd: '240.00' });
  put('customer', 'C-1', { customer_name: 'ACME', owner: '王强', credit_limit_usd: '5000.00' });
  put('customer', 'C-2', { customer_name: 'Globex', owner: '李四', credit_limit_usd: '7000.00' });
  put('assignment', 'A-1', { assignment_id: 'A-1', order_id: 'ORD-002' });

  const password = process.env.SEED_DEV_PASSWORD ?? DEV_PASSWORD_DEFAULT;
  await auth.api.signUpEmail({ body: { email: 'admin@local.test', name: '管理员', password } });
  await auth.api.signUpEmail({ body: { email: 'sales@local.test', name: '业务员甲', password } });

  const admin = appDb.sqlite.prepare("SELECT id FROM user WHERE email = 'admin@local.test'").get() as { id: string };
  const sales = appDb.sqlite.prepare("SELECT id FROM user WHERE email = 'sales@local.test'").get() as { id: string };
  appDb.sqlite.prepare("INSERT INTO app_user_roles (user_id, role_id) VALUES (?, 'role-admin')").run(admin.id);
  appDb.sqlite.prepare("INSERT INTO app_user_roles (user_id, role_id) VALUES (?, 'role-sales')").run(sales.id);

  appDb.sqlite.prepare("INSERT INTO app_object_grants (role_id, object_name, row_filter, visible_props) VALUES ('role-sales', 'order', ?, ?)").run(
    JSON.stringify({ owner: '王强' }),
    JSON.stringify(['order_no', 'owner', 'total_amount_usd']),
  );

  return { adminId: admin.id, salesId: sales.id };
}

async function main(): Promise<void> {
  try { process.loadEnvFile('.env'); } catch { /* no .env file is fine */ }
  const dbPath = process.env.DATABASE_PATH ?? 'data/dev.sqlite';
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
  const appDb = openDb(dbPath);
  migrate(appDb);
  const auth = createAuth(appDb);
  await seedDev(appDb, auth);
  console.log('seed-dev complete:', dbPath);
  console.log('accounts: admin@local.test, sales@local.test (password from SEED_DEV_PASSWORD, default dev-password-123)');
  appDb.sqlite.close();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
