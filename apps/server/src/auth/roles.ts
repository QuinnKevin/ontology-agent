import { eq } from 'drizzle-orm';
import type { AppDb } from '../db/client.ts';
import { appRoles, appUserRoles } from '../db/schema.ts';

export const ROLE_DEFS = [
  { name: 'sales', label: '业务员' },
  { name: 'manager', label: '主管' },
  { name: 'finance', label: '财务' },
  { name: 'admin', label: '本体管理员' },
] as const;

export type RoleName = (typeof ROLE_DEFS)[number]['name'];

export function ensureRoles(appDb: AppDb): void {
  for (const r of ROLE_DEFS) {
    appDb.sqlite
      .prepare('INSERT INTO app_roles (id, name, label) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET label = excluded.label')
      .run(`role-${r.name}`, r.name, r.label);
  }
}

export function getUserRole(appDb: AppDb, userId: string): { name: RoleName; label: string } | null {
  const row = appDb.db
    .select({ name: appRoles.name, label: appRoles.label })
    .from(appUserRoles)
    .innerJoin(appRoles, eq(appUserRoles.roleId, appRoles.id))
    .where(eq(appUserRoles.userId, userId))
    .get();
  return row ? { name: row.name as RoleName, label: row.label } : null;
}
