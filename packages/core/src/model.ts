export type PropertyType = 'text' | 'number' | 'money' | 'date' | 'reference';
export interface PropertyDef { name: string; type: PropertyType; required: boolean; refType?: string; sourceColumn?: string; displayName?: string; allowedValues?: string[]; }
export interface ObjectTypeDef { name: string; properties: PropertyDef[]; visibleRoles?: string[]; displayName?: string; }
export interface LinkDef { name: string; from: string; to: string; cardinality: '1:1' | '1:N' | 'N:M'; }
export type ConsequenceLevel = 'read' | 'internal-write' | 'external-effect';
export interface FieldRef { source: 'param' | 'instance'; paramName?: string; type?: string; id?: string; idParam?: string; prop?: string; }
export type CheckDef = { kind: 'equals'; left: FieldRef; right: FieldRef } | { kind: 'in-range'; field: FieldRef; min?: number; max?: number };
export interface ParamDef { name: string; type: PropertyType; required: boolean; }
export type ActionFunction = 'create-instance' | 'update-instance' | { fn: 'create-instance' | 'update-instance'; objectType?: string; idParam?: string; props?: Record<string, unknown> } | { fn: 'state-transition'; objectType?: string; idParam: string; field?: string; from?: string[]; to: string } | { fn: 'calculate'; field: string; op: 'multiply' | 'add'; a: { param?: string; value?: string | number }; b: { param?: string; value?: string | number } } | { fn: 'fill-default'; param: string; value: unknown };
export interface ActionDef { name: string; objectType: string; params: ParamDef[]; checks: CheckDef[]; level: ConsequenceLevel; functions: ActionFunction[]; affected?: { objectType: string; idParam: string }[]; preconditions?: { objectType: string; idParam: string; field: string; in: string[] }[]; approvalRoles?: string[]; }
export interface OntologyDef { objects: ObjectTypeDef[]; links: LinkDef[]; actions: ActionDef[]; }

const VALID_LEVELS: ConsequenceLevel[] = ['read', 'internal-write', 'external-effect'];
const VALID_PROP_TYPES: PropertyType[] = ['text', 'number', 'money', 'date', 'reference'];
const PROP_KEYS = ['name', 'type', 'required', 'refType', 'sourceColumn', 'displayName', 'allowedValues'];
const OBJECT_KEYS = ['name', 'properties', 'displayName', 'visibleRoles'];
const ACTION_KEYS = ['name', 'objectType', 'params', 'checks', 'level', 'functions', 'affected', 'preconditions', 'approvalRoles'];
export const FUNCTION_CATALOG = ['create-instance', 'update-instance', 'state-transition', 'calculate', 'condition-branch', 'fill-default'] as const;
const VALID_FUNCTIONS: readonly string[] = FUNCTION_CATALOG;

export function validateOntology(def: OntologyDef): { errors: string[] } {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const o of def.objects) {
    if (seen.has(o.name)) errors.push(`duplicate-object: ${o.name}`);
    seen.add(o.name);
    for (const k of Object.keys(o)) if (!OBJECT_KEYS.includes(k)) errors.push(`unknown-object-field: ${o.name}: ${k}(允许:${OBJECT_KEYS.join('/')})`);
    const propNames = new Set<string>();
    for (const p of o.properties) {
      for (const k of Object.keys(p)) if (!PROP_KEYS.includes(k)) errors.push(`unknown-property-field: ${o.name}.${p.name}: ${k}(允许:${PROP_KEYS.join('/')})`);
      if (propNames.has(p.name)) errors.push(`duplicate-property: ${o.name}.${p.name}`);
      propNames.add(p.name);
      if (!VALID_PROP_TYPES.includes(p.type)) errors.push(`invalid-property-type: ${o.name}.${p.name}: ${p.type}`);
      if (p.allowedValues !== undefined && (!Array.isArray(p.allowedValues) || p.allowedValues.some(x => typeof x !== 'string'))) errors.push(`allowed-values: ${o.name}.${p.name}: must be string array`);
      if (p.sourceColumn !== undefined && typeof p.sourceColumn !== 'string') errors.push(`invalid-property: ${o.name}.${p.name}: sourceColumn must be string`);
      if (p.displayName !== undefined && typeof p.displayName !== 'string') errors.push(`invalid-property: ${o.name}.${p.name}: displayName must be string`);
    }
    if (o.visibleRoles !== undefined && (!Array.isArray(o.visibleRoles) || o.visibleRoles.some(x => typeof x !== 'string'))) errors.push(`visible-roles: ${o.name}: must be string array`);
  }
  for (const l of def.links) {
    if (!seen.has(l.from)) errors.push(`link-endpoint-missing: ${l.name}: from ${l.from}`);
    if (!seen.has(l.to)) errors.push(`link-endpoint-missing: ${l.name}: to ${l.to}`);
  }
  const actionNames = new Set<string>();
  for (const a of def.actions) {
    if (actionNames.has(a.name)) errors.push(`duplicate-action: ${a.name}`);
    for (const k of Object.keys(a)) if (!ACTION_KEYS.includes(k)) errors.push(`unknown-action-field: ${a.name}: ${k}(允许:${ACTION_KEYS.join('/')})`);
    actionNames.add(a.name);
    if (!VALID_LEVELS.includes(a.level)) errors.push(`unknown-level: ${a.name}: ${a.level}`);
    if (!seen.has(a.objectType)) errors.push(`action-object-missing: ${a.name}: ${a.objectType}`);
    for (const f of a.functions) {
      if (typeof f === 'string') {
        if (!VALID_FUNCTIONS.includes(f)) errors.push(`invalid-function: ${a.name}: ${f}`);
        continue;
      }
      if (typeof f !== 'object' || f === null || typeof f.fn !== 'string' || !VALID_FUNCTIONS.includes(f.fn)) { errors.push(`invalid-function: ${a.name}: ${JSON.stringify(f)}`); continue; }
      if ('objectType' in f && f.objectType !== undefined && !seen.has(f.objectType)) errors.push(`invalid-function: ${a.name}: target object ${f.objectType} missing`);
      if (f.fn === 'state-transition') {
        if (typeof f.idParam !== 'string' || !f.idParam.trim()) errors.push(`invalid-function: ${a.name}: state-transition idParam must be string`);
        if (typeof f.to !== 'string' || !f.to.trim()) errors.push(`invalid-function: ${a.name}: state-transition to must be string`);
        if (f.from !== undefined && (!Array.isArray(f.from) || f.from.some(x => typeof x !== 'string'))) errors.push(`invalid-function: ${a.name}: state-transition from must be string array`);
        if (f.field !== undefined && typeof f.field !== 'string') errors.push(`invalid-function: ${a.name}: state-transition field must be string`);
        continue;
      }
      if (f.fn === 'calculate') {
        if (typeof f.field !== 'string' || !f.field.trim()) errors.push(`invalid-function: ${a.name}: calculate field must be string`);
        if (f.op !== 'multiply' && f.op !== 'add') errors.push(`invalid-function: ${a.name}: calculate op must be multiply/add`);
        if (typeof f.a?.param !== 'string' && (typeof f.a?.value !== 'string' && typeof f.a?.value !== 'number')) errors.push(`invalid-function: ${a.name}: calculate a must be param or value`);
        if (typeof f.b?.param !== 'string' && (typeof f.b?.value !== 'string' && typeof f.b?.value !== 'number')) errors.push(`invalid-function: ${a.name}: calculate b must be param or value`);
        continue;
      }
      if (f.fn === 'fill-default') {
        if (typeof f.param !== 'string' || !f.param.trim()) errors.push(`invalid-function: ${a.name}: fill-default param must be string`);
        continue;
      }
      if (f.idParam !== undefined && typeof f.idParam !== 'string') errors.push(`invalid-function: ${a.name}: idParam must be string`);
      if (f.props !== undefined && (typeof f.props !== 'object' || f.props === null || Array.isArray(f.props))) errors.push(`invalid-function: ${a.name}: props must be object`);
    }
    for (const af of a.affected ?? []) {
      if (typeof af !== 'object' || af === null || !seen.has(af.objectType) || typeof af.idParam !== 'string' || !af.idParam.trim()) errors.push(`invalid-affected: ${a.name}: ${JSON.stringify(af)}`);
    }
    for (const pc of a.preconditions ?? []) {
      if (typeof pc !== 'object' || pc === null || !seen.has(pc.objectType) || typeof pc.idParam !== 'string' || !pc.idParam.trim() || typeof pc.field !== 'string' || !Array.isArray(pc.in) || pc.in.some(x => typeof x !== 'string')) errors.push(`invalid-precondition: ${a.name}: ${JSON.stringify(pc)}`);
    }
    if (a.approvalRoles !== undefined && (!Array.isArray(a.approvalRoles) || a.approvalRoles.some(x => typeof x !== 'string'))) errors.push(`approval-roles: ${a.name}: must be string array`);
    for (const ch of a.checks) {
      const c = ch as unknown as Record<string, unknown>;
      if (typeof c !== 'object' || c === null || (c.kind !== 'equals' && c.kind !== 'in-range')) { errors.push(`invalid-check: ${a.name}: ${JSON.stringify(ch)}`); continue; }
      if (c.kind === 'equals') {
        if (!c.left || !c.right) errors.push(`invalid-check: ${a.name}: equals 需要 left 与 right`);
      } else if (!c.field) {
        errors.push(`invalid-check: ${a.name}: in-range 需要 field`);
      }
    }
  }
  return { errors };
}
