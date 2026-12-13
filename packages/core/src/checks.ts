import type { CheckDef, FieldRef } from './model.ts';
import type { QueryEngine } from './query.ts';

export interface CheckResult { passed: boolean; differences: { rule: string; expected: unknown; actual: unknown; missingSide?: 'left' | 'right'; missingRef?: unknown }[]; }

const resolve = async (ref: FieldRef, params: Record<string, unknown>, engine: QueryEngine): Promise<unknown> => {
  if (ref.source === 'param') return params[ref.paramName ?? ''];
  const id = ref.idParam ? String(params[ref.idParam] ?? '') : (ref.id ?? '');
  const inst = await engine.get(ref.type ?? '', id);
  return inst?.props[ref.prop ?? ''];
};

/** 状态机与前置条件守卫(引擎强制):state-transition 的 from 校验 + preconditions 的状态集合校验。 */
export async function runGuards(def: { objectType?: string; functions?: unknown[]; preconditions?: { objectType: string; idParam: string; field: string; in: string[] }[] }, params: Record<string, unknown>, engine: QueryEngine): Promise<CheckResult> {
  const differences: CheckResult['differences'] = [];
  for (const raw of def.functions ?? []) {
    const f = typeof raw === 'string' ? { fn: raw } : (raw as Record<string, unknown>);
    if (f.fn !== 'state-transition') continue;
    const objectType = String(f.objectType ?? def.objectType ?? '');
    const id = String(params[String(f.idParam)] ?? '');
    const field = String(f.field ?? 'status');
    const from = Array.isArray(f.from) ? (f.from as string[]) : [];
    const inst = objectType && id ? await engine.get(objectType, id) : null;
    if (!inst) { differences.push({ rule: 'state-in', expected: from.join('/') || '记录存在', actual: 'missing' }); continue; }
    const current = String(inst.props?.[field] ?? '');
    if (from.length > 0 && !from.includes(current)) differences.push({ rule: 'state-in', expected: `允许状态:${from.join('/')}`, actual: current });
  }
  for (const pc of def.preconditions ?? []) {
    const id = String(params[pc.idParam] ?? '');
    const inst = await engine.get(pc.objectType, id);
    if (!inst) { differences.push({ rule: 'state-in', expected: `前置:${pc.objectType}(${pc.field} ∈ ${pc.in.join('/')})`, actual: 'missing' }); continue; }
    const current = String(inst.props?.[pc.field] ?? '');
    if (!pc.in.includes(current)) differences.push({ rule: 'state-in', expected: `前置:${pc.objectType}(${pc.field} ∈ ${pc.in.join('/')})`, actual: current });
  }
  return { passed: differences.length === 0, differences };
}

/** 状态流转闭环软检查:按对象+字段汇总 from/to,报出「有进无出」与「有出无进」的状态(供审核与页面展示,不作硬校验)。 */
export function auditOntologyClosure(def: { objects: { name: string }[]; actions: { objectType: string; functions?: unknown[] }[] }): { objectType: string; field: string; noEntry: string[]; noExit: string[] }[] {
  const groups = new Map<string, { from: Set<string>; to: Set<string> }>();
  for (const a of def.actions ?? []) {
    for (const raw of a.functions ?? []) {
      const f = typeof raw === 'string' ? { fn: raw } : (raw as Record<string, unknown>);
      if (f.fn !== 'state-transition') continue;
      const objectType = String(f.objectType ?? a.objectType);
      const field = String(f.field ?? 'status');
      const key = objectType + '.' + field;
      const g = groups.get(key) ?? { from: new Set<string>(), to: new Set<string>() };
      for (const s of (Array.isArray(f.from) ? f.from : []) as string[]) g.from.add(s);
      g.to.add(String(f.to));
      groups.set(key, g);
    }
  }
  const out = [];
  for (const [key, g] of groups) {
    const [objectType, field] = key.split('.');
    out.push({ objectType, field, noEntry: [...g.from].filter(s => !g.to.has(s)), noExit: [...g.to].filter(s => !g.from.has(s)) });
  }
  return out;
}

export async function runChecks(checks: CheckDef[], params: Record<string, unknown>, engine: QueryEngine): Promise<CheckResult> {
  const differences: CheckResult['differences'] = [];
  for (const c of checks) {
    if (c.kind === 'equals') {
      const left = await resolve(c.left, params, engine);
      const right = await resolve(c.right, params, engine);
      if (left === undefined || left === null || right === undefined || right === null) {
        const missingSide = (left === undefined || left === null) ? 'left' : 'right';
        const missingRef = missingSide === 'left' ? c.left : c.right;
        differences.push({ rule: 'equals', expected: 'value present', actual: 'missing', missingSide, missingRef });
        continue;
      }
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