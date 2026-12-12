const VALID_LEVELS = ['read', 'internal-write', 'external-effect'];
const VALID_PROP_TYPES = ['text', 'number', 'money', 'date', 'reference'];
export function validateOntology(def) {
    const errors = [];
    const seen = new Set();
    for (const o of def.objects) {
        if (seen.has(o.name))
            errors.push(`duplicate-object: ${o.name}`);
        seen.add(o.name);
        const propNames = new Set();
        for (const p of o.properties) {
            if (propNames.has(p.name))
                errors.push(`duplicate-property: ${o.name}.${p.name}`);
            propNames.add(p.name);
            if (!VALID_PROP_TYPES.includes(p.type))
                errors.push(`invalid-property-type: ${o.name}.${p.name}: ${p.type}`);
        }
    }
    for (const l of def.links) {
        if (!seen.has(l.from))
            errors.push(`link-endpoint-missing: ${l.name}: from ${l.from}`);
        if (!seen.has(l.to))
            errors.push(`link-endpoint-missing: ${l.name}: to ${l.to}`);
    }
    const actionNames = new Set();
    for (const a of def.actions) {
        if (actionNames.has(a.name))
            errors.push(`duplicate-action: ${a.name}`);
        actionNames.add(a.name);
        if (!VALID_LEVELS.includes(a.level))
            errors.push(`unknown-level: ${a.name}: ${a.level}`);
        if (!seen.has(a.objectType))
            errors.push(`action-object-missing: ${a.name}: ${a.objectType}`);
    }
    return { errors };
}
