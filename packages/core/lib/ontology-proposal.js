import { validateOntology } from './model.js';
export function reviewProposal(entries, decisions, current) {
    const errors = [];
    const byId = new Map(entries.map(e => [e.id, { ...e }]));
    for (const d of decisions) {
        const e = byId.get(d.id);
        if (!e) {
            errors.push(`unknown-entry: ${d.id}`);
            continue;
        }
        if (d.decision === 'accept') {
            if (!e.evidence) {
                errors.push(`evidence-required: ${d.id}`);
                continue;
            }
            if (d.modifiedContent !== undefined) {
                e.modifiedContent = d.modifiedContent;
                e.status = 'modified';
            }
            else {
                e.status = 'accepted';
            }
        }
        else {
            if (!d.reason?.trim()) {
                errors.push(`reject-reason-required: ${d.id}`);
                continue;
            }
            e.status = 'rejected';
            e.reason = d.reason;
        }
    }
    const applied = {
        objects: (current?.objects ?? []).map(o => ({ ...o, properties: [...o.properties] })),
        links: [...(current?.links ?? [])],
        actions: [...(current?.actions ?? [])],
    };
    const upsertObject = (o) => {
        const found = applied.objects.find(x => x.name === o.name);
        const properties = [...(o.properties ?? [])];
        if (found) {
            found.properties = properties;
            if (o.displayName !== undefined)
                found.displayName = o.displayName;
            if (o.visibleRoles !== undefined)
                found.visibleRoles = o.visibleRoles;
        }
        else {
            applied.objects.push({ name: o.name, properties, ...(o.displayName !== undefined ? { displayName: o.displayName } : {}), ...(o.visibleRoles !== undefined ? { visibleRoles: o.visibleRoles } : {}) });
        }
    };
    const mergeProperty = (p) => {
        const obj = applied.objects.find(o => o.name === p.object);
        if (obj) {
            const i = obj.properties.findIndex(x => x.name === p.property.name);
            if (i >= 0)
                obj.properties[i] = p.property;
            else
                obj.properties.push(p.property);
        }
        else {
            applied.objects.push({ name: p.object, properties: [p.property] });
        }
    };
    const changes = [];
    const seenNames = new Set();
    for (const e of byId.values()) {
        if (e.status !== 'accepted' && e.status !== 'modified')
            continue;
        const content = (e.status === 'modified' ? e.modifiedContent : e.content);
        const beforeOf = (kind, name) => {
            if (kind === 'object')
                return applied.objects.find(o => o.name === name);
            if (kind === 'link')
                return applied.links.find(x => x.name === name);
            if (kind === 'action')
                return applied.actions.find(x => x.name === name);
            return undefined;
        };
        if (e.kind === 'object') {
            const o = content;
            if (seenNames.has(o.name)) {
                errors.push(`duplicate-object: ${o.name}`);
                continue;
            }
            seenNames.add(o.name);
            changes.push({ id: e.id, decision: 'accept', before: e.status === 'modified' ? e.content : beforeOf('object', o.name), after: o });
            upsertObject(o);
        }
        else if (e.kind === 'property') {
            const p = content;
            changes.push({ id: e.id, decision: 'accept', before: applied.objects.find(o => o.name === p.object)?.properties.find(x => x.name === p.property.name), after: p.property });
            mergeProperty(p);
        }
        else if (e.kind === 'link') {
            const l = content;
            changes.push({ id: e.id, decision: 'accept', before: beforeOf('link', l.name), after: l });
            const i = applied.links.findIndex(x => x.name === l.name);
            if (i >= 0)
                applied.links[i] = l;
            else
                applied.links.push(l);
        }
        else if (e.kind === 'action') {
            const a = content;
            changes.push({ id: e.id, decision: 'accept', before: beforeOf('action', a.name), after: a });
            const i = applied.actions.findIndex(x => x.name === a.name);
            if (i >= 0)
                applied.actions[i] = a;
            else
                applied.actions.push(a);
        }
    }
    const valErrors = validateOntology(applied).errors;
    const allErrors = [...errors, ...valErrors];
    if (allErrors.length > 0) {
        return { applied: { objects: (current?.objects ?? []).map(o => ({ ...o, properties: [...o.properties] })), links: [...(current?.links ?? [])], actions: [...(current?.actions ?? [])] }, errors: allErrors, reviewed: [...byId.values()], changes: [] };
    }
    return { applied, errors, reviewed: [...byId.values()], changes };
}
