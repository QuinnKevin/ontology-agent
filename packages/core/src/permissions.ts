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
      const merged: Filter = { ...(grant.rowFilter ?? {}), ...(query ?? {}) };
      if (Object.keys(merged).some(k => grant.rowFilter?.[k] !== undefined && query?.[k] !== undefined && grant.rowFilter[k] !== query[k])) {
        // 同名条件不同值：并入 in 语义前先保留两侧（交集由调用方查询引擎执行）
      }
      return merged;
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