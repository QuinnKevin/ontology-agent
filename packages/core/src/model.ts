export type PropertyType = 'text' | 'number' | 'money' | 'date' | 'reference';
export interface PropertyDef { name: string; type: PropertyType; required: boolean; refType?: string; }
export interface ObjectTypeDef { name: string; properties: PropertyDef[]; }
export interface LinkDef { name: string; from: string; to: string; cardinality: '1:1' | '1:N' | 'N:M'; }
export type ConsequenceLevel = 'read' | 'internal-write' | 'external-effect';
export interface FieldRef { source: 'param' | 'instance'; paramName?: string; type?: string; id?: string; idParam?: string; prop?: string; }
export type CheckDef = { kind: 'equals'; left: FieldRef; right: FieldRef } | { kind: 'in-range'; field: FieldRef; min?: number; max?: number };
export interface ParamDef { name: string; type: PropertyType; required: boolean; }
export type ActionFunction = 'create-instance' | 'update-instance' | { fn: 'create-instance' | 'update-instance'; objectType?: string; idParam?: string; props?: Record<string, unknown> };
export interface ActionDef { name: string; objectType: string; params: ParamDef[]; checks: CheckDef[]; level: ConsequenceLevel; functions: ActionFunction[]; affected?: { objectType: string; idParam: string }[]; }
export interface OntologyDef { objects: ObjectTypeDef[]; links: LinkDef[]; actions: ActionDef[]; }

const VALID_LEVELS: ConsequenceLevel[] = ['read', 'internal-write', 'external-effect'];
const VALID_PROP_TYPES: PropertyType[] = ['text', 'number', 'money', 'date', 'reference'];
export const FUNCTION_CATALOG = ['create-instance', 'update-instance', 'state-transition', 'calculate', 'condition-branch', 'fill-default'] as const;
const VALID_FUNCTIONS: readonly string[] = FUNCTION_CATALOG;

export function validateOntology(def: OntologyDef): { errors: string[] } {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const o of def.objects) {
    if (seen.has(o.name)) errors.push(`duplicate-object: ${o.name}`);
    seen.add(o.name);
    const propNames = new Set<string>();
    for (const p of o.properties) {
      if (propNames.has(p.name)) errors.push(`duplicate-property: ${o.name}.${p.name}`);
      propNames.add(p.name);
      if (!VALID_PROP_TYPES.includes(p.type)) errors.push(`invalid-property-type: ${o.name}.${p.name}: ${p.type}`);
    }
  }
  for (const l of def.links) {
    if (!seen.has(l.from)) errors.push(`link-endpoint-missing: ${l.name}: from ${l.from}`);
    if (!seen.has(l.to)) errors.push(`link-endpoint-missing: ${l.name}: to ${l.to}`);
  }
  const actionNames = new Set<string>();
  for (const a of def.actions) {
    if (actionNames.has(a.name)) errors.push(`duplicate-action: ${a.name}`);
    actionNames.add(a.name);
    if (!VALID_LEVELS.includes(a.level)) errors.push(`unknown-level: ${a.name}: ${a.level}`);
    if (!seen.has(a.objectType)) errors.push(`action-object-missing: ${a.name}: ${a.objectType}`);
    for (const f of a.functions) {
      if (typeof f === 'string') {
        if (!VALID_FUNCTIONS.includes(f)) errors.push(`invalid-function: ${a.name}: ${f}`);
        continue;
      }
      if (typeof f !== 'object' || f === null || typeof f.fn !== 'string' || !VALID_FUNCTIONS.includes(f.fn)) { errors.push(`invalid-function: ${a.name}: ${JSON.stringify(f)}`); continue; }
      if (f.objectType !== undefined && !seen.has(f.objectType)) errors.push(`invalid-function: ${a.name}: target object ${f.objectType} missing`);
      if (f.idParam !== undefined && typeof f.idParam !== 'string') errors.push(`invalid-function: ${a.name}: idParam must be string`);
      if (f.props !== undefined && (typeof f.props !== 'object' || f.props === null || Array.isArray(f.props))) errors.push(`invalid-function: ${a.name}: props must be object`);
    }
    for (const af of a.affected ?? []) {
      if (typeof af !== 'object' || af === null || !seen.has(af.objectType) || typeof af.idParam !== 'string' || !af.idParam.trim()) errors.push(`invalid-affected: ${a.name}: ${JSON.stringify(af)}`);
    }
  }
  return { errors };
}
