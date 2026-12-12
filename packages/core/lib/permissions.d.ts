import type { Filter } from './query.ts';
export interface RoleDef {
    name: string;
    objectGrants: Record<string, {
        rowFilter?: Filter;
        visibleProps?: string[];
    }>;
    actionGrants: string[];
}
export interface Permissions {
    effectiveFilter(role: string, type: string, query?: Filter): Filter | null;
    visibleProps(role: string, type: string): string[] | null;
    canApprove(role: string, action: string): boolean;
}
export declare function createPermissions(roles: RoleDef[]): Permissions;
