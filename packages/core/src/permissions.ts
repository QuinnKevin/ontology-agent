import type { Filter } from './query.ts';

export interface RoleDef {
  name: string;
  objectGrants: Record<string, { rowFilter?: Filter; visibleProps?: string[] }>;
  actionGrants: string[];
}
export interface Permissions {
  effectiveFilter(role: string, type: string, query?: Filter): Filter | null;
  visibleProps(role: string, type: string): string[] | null;
  canApprove(role: string, action: string): boolean;
}

export function createPermissions(roles: RoleDef[]): Permissions {
  const byName = new Map(roles.map(r => [r.name, r]));
  return {
    effectiveFilter(role, type, query) {
      const r = byName.get(role);
      const grant = r?.objectGrants[type];
      if (!grant) return null;
      return { ...(grant.rowFilter ?? {}), ...(query ?? {}) };
    },
    visibleProps(role, type) {
      const r = byName.get(role);
      const grant = r?.objectGrants[type];
      if (!grant) return null;
      return grant.visibleProps ? [...grant.visibleProps] : [];
    },
    canApprove(role, action) { return byName.get(role)?.actionGrants.includes(action) ?? false; },
  };
}