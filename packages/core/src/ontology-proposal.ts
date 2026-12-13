import { validateOntology, type OntologyDef, type ObjectTypeDef, type PropertyDef, type LinkDef, type ActionDef } from './model.ts';

export type ProposalKind = 'object' | 'property' | 'link' | 'action';
export interface ProposalEntry { id: string; kind: ProposalKind; content: unknown; evidence?: string; status?: 'pending'|'accepted'|'modified'|'rejected'; modifiedContent?: unknown; reason?: string; submitterSession?: string; }
export interface ReviewDecision { id: string; decision: 'accept' | 'reject'; modifiedContent?: unknown; reason?: string; }
export interface ReviewChange { id: string; decision: 'accept' | 'reject'; before?: unknown; after?: unknown; }
export interface ReviewResult { applied: OntologyDef; errors: string[]; reviewed: ProposalEntry[]; changes: ReviewChange[]; }

/** 动作定义中的实例字段引用必须存在于目标对象的属性里(生成时用实际字段名,审批时兜底校验并提示可用字段)。 */
export function validateFieldReferences(applied: OntologyDef): string[] {
  const errors: string[] = [];
  const objects = new Map(applied.objects.map(o => [o.name, o]));
  const refs: { action: string; target: string; prop: string }[] = [];
  for (const a of applied.actions ?? []) {
    const target = a.objectType;
    const collect = (r: unknown) => {
      const f = r as { source?: string; type?: string; prop?: string } | undefined;
      if (f?.source === 'instance') refs.push({ action: a.name, target: f.type ?? target, prop: String(f.prop ?? '') });
    };
    for (const c of a.checks ?? []) {
      if (c.kind === 'equals') { collect(c.left); collect(c.right); }
      else if (c.kind === 'in-range') collect(c.field);
    }
    for (const raw of a.functions ?? []) {
      const f = typeof raw === 'string' ? { fn: raw } : (raw as Record<string, unknown>);
      if (f.fn === 'state-transition' && f.field) refs.push({ action: a.name, target: String(f.objectType ?? target), prop: String(f.field) });
      if (f.fn === 'update-instance') {
        for (const prop of Object.keys((f.props as Record<string, unknown>) ?? {})) refs.push({ action: a.name, target: String(f.objectType ?? target), prop });
      }
    }
    for (const pc of a.preconditions ?? []) refs.push({ action: a.name, target: pc.objectType, prop: pc.field });
  }
  for (const r of refs) {
    const obj = objects.get(r.target);
    if (!obj) { errors.push(`动作「${r.action}」引用了不存在的对象「${r.target}」`); continue; }
    if (!obj.properties.some(p => p.name === r.prop)) {
      errors.push(`动作「${r.action}」在对象「${r.target}」上引用了不存在的字段「${r.prop}」,可用字段:${obj.properties.map(p => p.name).join(',') || '(无)'}`);
    }
  }
  return errors;
}

export function reviewProposal(entries: ProposalEntry[], decisions: ReviewDecision[], current?: OntologyDef): ReviewResult {
  const errors: string[] = [];
  const byId = new Map(entries.map(e => [e.id, { ...e }]));
  for (const d of decisions) {
    const e = byId.get(d.id);
    if (!e) { errors.push(`unknown-entry: ${d.id}`); continue; }
    if (d.decision === 'accept') {
      if (!e.evidence) { errors.push(`evidence-required: ${d.id}`); continue; }
      if (d.modifiedContent !== undefined) { e.modifiedContent = d.modifiedContent; e.status = 'modified'; } else { e.status = 'accepted'; }
    } else {
      if (!d.reason?.trim()) { errors.push(`reject-reason-required: ${d.id}`); continue; }
      e.status = 'rejected'; e.reason = d.reason;
    }
  }
  const applied: OntologyDef = {
    objects: (current?.objects ?? []).map(o => ({ ...o, properties: [...o.properties] })),
    links: [...(current?.links ?? [])],
    actions: [...(current?.actions ?? [])],
  };
  const upsertObject = (o: ObjectTypeDef) => {
    const found = applied.objects.find(x => x.name === o.name);
    const properties = [...(o.properties ?? [])];
    if (found) {
      found.properties = properties;
      if (o.displayName !== undefined) found.displayName = o.displayName;
      if (o.visibleRoles !== undefined) found.visibleRoles = o.visibleRoles;
    } else {
      applied.objects.push({ name: o.name, properties, ...(o.displayName !== undefined ? { displayName: o.displayName } : {}), ...(o.visibleRoles !== undefined ? { visibleRoles: o.visibleRoles } : {}) });
    }
  };
  const mergeProperty = (p: { object: string; property: PropertyDef }) => {
    const obj = applied.objects.find(o => o.name === p.object);
    if (obj) {
      const i = obj.properties.findIndex(x => x.name === p.property.name);
      if (i >= 0) obj.properties[i] = p.property; else obj.properties.push(p.property);
    } else {
      applied.objects.push({ name: p.object, properties: [p.property] });
    }
  };
  const changes: ReviewChange[] = [];
  const seenNames = new Set<string>();
  for (const e of byId.values()) {
    if (e.status !== 'accepted' && e.status !== 'modified') continue;
    const content = (e.status === 'modified' ? e.modifiedContent : e.content) as unknown as Record<string, unknown>;
    const beforeOf = (kind: string, name: string) => {
      if (kind === 'object') return applied.objects.find(o => o.name === name);
      if (kind === 'link') return applied.links.find(x => x.name === name);
      if (kind === 'action') return applied.actions.find(x => x.name === name);
      return undefined;
    };
    if (e.kind === 'object') {
      const o = content as unknown as ObjectTypeDef;
      if (seenNames.has(o.name)) { errors.push(`duplicate-object: ${o.name}`); continue; }
      seenNames.add(o.name);
      changes.push({ id: e.id, decision: 'accept', before: e.status === 'modified' ? e.content : beforeOf('object', o.name), after: o });
      upsertObject(o);
    } else if (e.kind === 'property') {
      const p = content as unknown as { object: string; property: PropertyDef };
      changes.push({ id: e.id, decision: 'accept', before: applied.objects.find(o => o.name === p.object)?.properties.find(x => x.name === p.property.name), after: p.property });
      mergeProperty(p);
    } else if (e.kind === 'link') {
      const l = content as unknown as LinkDef;
      changes.push({ id: e.id, decision: 'accept', before: beforeOf('link', l.name), after: l });
      const i = applied.links.findIndex(x => x.name === l.name);
      if (i >= 0) applied.links[i] = l; else applied.links.push(l);
    } else if (e.kind === 'action') {
      const a = content as unknown as ActionDef;
      changes.push({ id: e.id, decision: 'accept', before: beforeOf('action', a.name), after: a });
      const i = applied.actions.findIndex(x => x.name === a.name);
      if (i >= 0) applied.actions[i] = a; else applied.actions.push(a);
    }
  }
  const crossErrors = validateFieldReferences(applied);
  const valErrors = validateOntology(applied).errors;
  const allErrors = [...errors, ...crossErrors, ...valErrors];
  if (allErrors.length > 0) {
    return { applied: { objects: (current?.objects ?? []).map(o => ({ ...o, properties: [...o.properties] })), links: [...(current?.links ?? [])], actions: [...(current?.actions ?? [])] }, errors: allErrors, reviewed: [...byId.values()], changes: [] };
  }
  return { applied, errors, reviewed: [...byId.values()], changes };
}