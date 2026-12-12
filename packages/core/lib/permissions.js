export function createPermissions(roles) {
    const byName = new Map(roles.map(r => [r.name, r]));
    return {
        effectiveFilter(role, type, query) {
            const r = byName.get(role);
            const grant = r?.objectGrants[type];
            if (!grant)
                return null;
            const merged = { ...(grant.rowFilter ?? {}) };
            for (const [k, v] of Object.entries(query ?? {})) {
                const rowVal = merged[k];
                if (rowVal === undefined) {
                    merged[k] = v;
                    continue;
                }
                if (typeof v === 'object' && v !== null && 'in' in v) {
                    merged[k] = v;
                    continue;
                }
                merged[k] = { in: [rowVal, v] };
            }
            return merged;
        },
        visibleProps(role, type) {
            const r = byName.get(role);
            const grant = r?.objectGrants[type];
            if (!grant)
                return null;
            return grant.visibleProps ? [...grant.visibleProps] : [];
        },
        canApprove(role, action) { return byName.get(role)?.actionGrants.includes(action) ?? false; },
    };
}
