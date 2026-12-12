import { validateOntology, type OntologyDef, type ObjectTypeDef, type PropertyDef, type LinkDef, type ActionDef } from './model.ts';

export type ProposalKind = 'object' | 'property' | 'link' | 'action';
export interface ProposalEntry { id: string; kind: ProposalKind; content: unknown; evidence?: string; status?: 'pending'|'accepted'|'modified'|'rejected'; modifiedContent?: unknown; reason?: string; }
export interface ReviewDecision { id: string; decision: 'accept' | 'reject'; modifiedContent?: unknown; reason?: string; }
export interface ReviewResult { applied: OntologyDef; errors: string[]; }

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
  const upsertObject = (name: string, properties: PropertyDef[]) => {
    const found = applied.objects.find(o => o.name === name);
    if (found) found.properties = properties; else applied.objects.push({ name, properties });
  };
  for (const e of byId.values()) {
    if (e.status !== 'accepted' && e.status !== 'modified') continue;
    const content = (e.status === 'modified' ? e.modifiedContent : e.content) as unknown as Record<string, unknown>;
    if (e.kind === 'object') {
      const o = content as unknown as ObjectTypeDef;
      upsertObject(o.name, [...(o.properties ?? [])]);
    } else if (e.kind === 'property') {
      const p = content as unknown as { object: string; property: PropertyDef };
      upsertObject(p.object, [p.property]);
    } else if (e.kind === 'link') {
      const l = content as unknown as LinkDef;
      const i = applied.links.findIndex(x => x.name === l.name);
      if (i >= 0) applied.links[i] = l; else applied.links.push(l);
    } else if (e.kind === 'action') {
      const a = content as unknown as ActionDef;
      const i = applied.actions.findIndex(x => x.name === a.name);
      if (i >= 0) applied.actions[i] = a; else applied.actions.push(a);
    }
  }
  errors.push(...validateOntology(applied).errors);
  return { applied, errors };
}