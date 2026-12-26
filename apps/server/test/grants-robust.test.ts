import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db/client.ts';
import { migrate } from '../src/db/migrate.ts';
import { abilityForUser } from '../src/permissions/ability.ts';

describe('malformed object grants fail closed', () => {
  it('ignores grants with invalid JSON or wrong shape instead of throwing', () => {
    const appDb = openDb(':memory:');
    migrate(appDb);
    appDb.sqlite.prepare("INSERT INTO app_roles (id, name, label) VALUES ('r-bad', 'bad', '坏角色')").run();
    appDb.sqlite.prepare("INSERT INTO user (id, name, email, email_verified, image, created_at, updated_at) VALUES ('u-bad', '坏', 'bad@example.com', 0, NULL, 0, 0)").run();
    appDb.sqlite.prepare("INSERT INTO app_user_roles (user_id, role_id) VALUES ('u-bad', 'r-bad')").run();
    appDb.sqlite.prepare("INSERT INTO app_object_grants (role_id, object_name, row_filter, visible_props) VALUES ('r-bad', 'order', '{broken', NULL)").run();
    appDb.sqlite.prepare("INSERT INTO app_object_grants (role_id, object_name, row_filter, visible_props) VALUES ('r-bad', 'customer', NULL, 'not-json')").run();

    const ability = abilityForUser(appDb, 'u-bad');
    expect(ability.can('read', 'order')).toBe(false);
    expect(ability.can('read', 'customer')).toBe(false);
    appDb.sqlite.close();
  });
});
