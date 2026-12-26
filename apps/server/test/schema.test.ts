import { describe, expect, it } from 'vitest';
import { openDb, type AppDb } from '../src/db/client.ts';
import { migrate } from '../src/db/migrate.ts';

const APP_TABLES = ['app_roles', 'app_user_roles', 'app_object_grants', 'app_action_grants', 'app_ontology_versions', 'app_instances'];
const AUTH_TABLES = ['user', 'session', 'account', 'verification'];

function freshDb(): AppDb {
  const appDb = openDb(':memory:');
  migrate(appDb);
  return appDb;
}

describe('sqlite schema and migrations', () => {
  it('creates all app and auth tables and enables foreign keys', () => {
    const appDb = freshDb();
    const tables = new Set((appDb.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((r) => r.name));
    for (const name of [...APP_TABLES, ...AUTH_TABLES]) expect(tables.has(name), name).toBe(true);
    expect(appDb.sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(appDb.sqlite.pragma('journal_mode', { simple: true })).toBe('memory');
    appDb.sqlite.close();
  });

  it('is idempotent: migrate twice does not throw', () => {
    const appDb = openDb(':memory:');
    migrate(appDb);
    expect(() => migrate(appDb)).not.toThrow();
    appDb.sqlite.close();
  });

  it('rejects duplicate role names', () => {
    const appDb = freshDb();
    appDb.sqlite.prepare("INSERT INTO app_roles (id, name, label) VALUES ('r1', 'sales', '业务员')").run();
    expect(() => appDb.sqlite.prepare("INSERT INTO app_roles (id, name, label) VALUES ('r2', 'sales', '业务员')").run()).toThrow(/UNIQUE/);
    appDb.sqlite.close();
  });

  it('rejects an object grant pointing at a missing role (foreign key on)', () => {
    const appDb = freshDb();
    expect(() => appDb.sqlite.prepare("INSERT INTO app_object_grants (role_id, object_name) VALUES ('nope', 'order')").run()).toThrow(/FOREIGN KEY/);
    appDb.sqlite.close();
  });
});
