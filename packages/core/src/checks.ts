import type { CheckDef, FieldRef } from './model.ts';
import type { QueryEngine } from './query.ts';

export interface CheckResult { passed: boolean; differences: { rule: string; expected: unknown; actual: unknown }[]; }

const resolve = async (ref: FieldRef, params: Record<string, unknown>, engine: QueryEngine): Promise<unknown> => {
  if (ref.source === 'param') return params[ref.paramName ?? ''];
  const id = ref.idParam ? String(params[ref.idParam] ?? '') : (ref.id ?? '');
  const inst = await engine.get(ref.type ?? '', id);
  return inst?.props[ref.prop ?? ''];
};

export async function runChecks(checks: CheckDef[], params: Record<string, unknown>, engine: QueryEngine): Promise<CheckResult> {
  const differences: CheckResult['differences'] = [];
  for (const c of checks) {
    if (c.kind === 'equals') {
      const left = await resolve(c.left, params, engine);
      const right = await resolve(c.right, params, engine);
      if (left === undefined || right === undefined || left === null || right === null) { differences.push({ rule: 'equals', expected: 'value present', actual: 'missing' }); continue; }
      if (String(left) !== String(right)) differences.push({ rule: 'equals', expected: right, actual: left });
    } else if (c.kind === 'in-range') {
      const raw = await resolve(c.field, params, engine);
      const v = Number(raw);
      if (raw === undefined || raw === null || Number.isNaN(v)) { differences.push({ rule: 'in-range', expected: 'value present', actual: 'missing' }); continue; }
      if (c.min !== undefined && v < c.min) differences.push({ rule: 'in-range', expected: `>= ${c.min}`, actual: v });
      if (c.max !== undefined && v > c.max) differences.push({ rule: 'in-range', expected: `<= ${c.max}`, actual: v });
    }
  }
  return { passed: differences.length === 0, differences };
}