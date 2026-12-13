const VALID_LEVELS = ['read', 'internal-write', 'external-effect'];
const VALID_PROP_TYPES = ['text', 'number', 'money', 'date', 'reference'];
export const FUNCTION_CATALOG = ['create-instance', 'update-instance', 'state-transition', 'calculate', 'condition-branch', 'fill-default'];
const VALID_FUNCTIONS = FUNCTION_CATALOG;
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
        for (const f of a.functions) {
            if (typeof f === 'string') {
                if (!VALID_FUNCTIONS.includes(f))
                    errors.push(`invalid-function: ${a.name}: ${f}`);
                continue;
            }
            if (typeof f !== 'object' || f === null || typeof f.fn !== 'string' || !VALID_FUNCTIONS.includes(f.fn)) {
                errors.push(`invalid-function: ${a.name}: ${JSON.stringify(f)}`);
                continue;
            }
            if (f.objectType !== undefined && !seen.has(f.objectType))
                errors.push(`invalid-function: ${a.name}: target object ${f.objectType} missing`);
            if (f.idParam !== undefined && typeof f.idParam !== 'string')
                errors.push(`invalid-function: ${a.name}: idParam must be string`);
            if (f.props !== undefined && (typeof f.props !== 'object' || f.props === null || Array.isArray(f.props)))
                errors.push(`invalid-function: ${a.name}: props must be object`);
        }
        for (const af of a.affected ?? []) {
            if (typeof af !== 'object' || af === null || !seen.has(af.objectType) || typeof af.idParam !== 'string' || !af.idParam.trim())
                errors.push(`invalid-affected: ${a.name}: ${JSON.stringify(af)}`);
        }
    }
    return { errors };
}
