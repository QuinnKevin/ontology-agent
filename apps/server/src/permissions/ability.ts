import { createMongoAbility } from '@casl/ability';
import { eq } from 'drizzle-orm';
import type { AppDb } from '../db/client.ts';
import { appActionGrants, appObjectGrants, appUserRoles } from '../db/schema.ts';
import type { OntologyDef } from '../ontology/repository.ts';

export interface ObjectGrant {
  objectName: string;
  rowFilter: Record<string, unknown> | null;
  visibleProps: string[] | null;
}
export interface RoleGrants {
  objectGrants: ObjectGrant[];
  actionGrants: string[];
}

export type Ability = ReturnType<typeof createMongoAbility>;

export const EMPTY_GRANTS: RoleGrants = { objectGrants: [], actionGrants: [] };

export function actionSubject(actionName: string): string {
  return `action:${actionName}`;
}

export function buildAbility(grants: RoleGrants): Ability {
  const rules: Record<string, unknown>[] = [];
  for (const g of grants.objectGrants) {
    // An empty field list means no field may be read -> the object is not accessible.
    // (CASL throws on an empty fields array, so omit the rule entirely: fail closed.)
    if (g.visibleProps !== null && g.visibleProps.length === 0) continue;
    rules.push({
      action: 'read',
      subject: g.objectName,
      ...(g.visibleProps !== null ? { fields: g.visibleProps } : {}),
      ...(g.rowFilter ? { conditions: g.rowFilter } : {}),
    });
  }
  for (const a of grants.actionGrants) rules.push({ action: 'approve', subject: actionSubject(a) });
  return createMongoAbility(rules as never);
}

export function accessibleObjects(ability: Ability, ontology: OntologyDef): string[] {
  return ontology.objects.filter((o) => ability.can('read', o.name)).map((o) => o.name);
}

export function visibleFields(ability: Ability, ontology: OntologyDef, objectName: string): string[] {
  const obj = ontology.objects.find((o) => o.name === objectName);
  if (!obj) return [];
  return obj.properties.filter((p) => ability.can('read', objectName, p.name)).map((p) => p.name);
}

/**
 * Row condition for a granted object. Null means unrestricted.
 * One object grant per role object is enforced by the schema, so there is at most one rule.
 */
export function rowCondition(ability: Ability, objectName: string): Record<string, unknown> | null {
  const rules = (ability.rules as { action?: string; subject?: unknown; conditions?: Record<string, unknown> }[]).filter(
    (r) => r.action === 'read' && r.subject === objectName,
  );
  if (rules.length === 0) throw new Error(`rowCondition: no read grant for ${objectName}`);
  if (rules.some((r) => !r.conditions)) return null;
  if (rules.length === 1) return { ...rules[0].conditions };
  throw new Error(`multiple conditional read rules for ${objectName} are not supported`);
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

const parseObjectGrant = (row: { objectName: string; rowFilter: string | null; visibleProps: string | null }): ObjectGrant | null => {
  let rowFilter: Record<string, unknown> | null = null;
  if (row.rowFilter !== null) {
    try {
      const parsed: unknown = JSON.parse(row.rowFilter);
      if (!isRecord(parsed)) return null;
      rowFilter = parsed;
    } catch {
      return null;
    }
  }
  let visibleProps: string[] | null = null;
  if (row.visibleProps !== null) {
    try {
      const parsed: unknown = JSON.parse(row.visibleProps);
      if (!Array.isArray(parsed) || parsed.some((x) => typeof x !== 'string')) return null;
      visibleProps = parsed as string[];
    } catch {
      return null;
    }
  }
  return { objectName: row.objectName, rowFilter, visibleProps };
};

export function getGrantsForUser(appDb: AppDb, userId: string): RoleGrants | null {
  const ur = appDb.db
    .select({ roleId: appUserRoles.roleId })
    .from(appUserRoles)
    .where(eq(appUserRoles.userId, userId))
    .get();
  if (!ur) return null;

  const objRows = appDb.db
    .select()
    .from(appObjectGrants)
    .where(eq(appObjectGrants.roleId, ur.roleId))
    .all();
  const actRows = appDb.db
    .select()
    .from(appActionGrants)
    .where(eq(appActionGrants.roleId, ur.roleId))
    .all();

  const objectGrants: ObjectGrant[] = [];
  for (const row of objRows) {
    const grant = parseObjectGrant(row);
    // Malformed grant JSON/shape is ignored -> that object stays inaccessible (fail closed).
    if (grant) objectGrants.push(grant);
  }

  return {
    objectGrants,
    actionGrants: actRows.map((a) => a.actionName),
  };
}

export function abilityForUser(appDb: AppDb, userId: string): Ability {
  return buildAbility(getGrantsForUser(appDb, userId) ?? EMPTY_GRANTS);
}
