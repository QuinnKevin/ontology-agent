import { importCsv } from '@agent-platform/core';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** 演示场景基础数据文件:文件名 → 对象类型。业务单据由演示环节现场创建,不在此列。 */
export const SCENARIO_SPEC = [
  { file: 'customers.csv', objectType: 'customer' },
  { file: 'contacts.csv', objectType: 'contact' },
  { file: 'products.csv', objectType: 'product' },
  { file: 'suppliers.csv', objectType: 'supplier' },
  { file: 'inquiries.csv', objectType: 'inquiry' },
];

const PROP_TYPES = ['text', 'number', 'money', 'date', 'reference'];
const LEVELS = ['read', 'internal-write', 'external-effect'];
const CARDINALITIES = ['1:1', '1:N', 'N:M'];
const FNS = ['create-instance', 'update-instance'];
const KINDS = ['object', 'property', 'link', 'action'];

const err = (id, msg) => `条目 ${id} 字段错误:${msg}`;

const checkProperty = (id, p) => {
  const out = [];
  if (typeof p?.name !== 'string' || !p.name.trim()) out.push(err(id, `属性缺少名称:${JSON.stringify(p)}`));
  if (!PROP_TYPES.includes(p?.type)) out.push(err(id, `属性 ${p?.name} 类型无效:${p?.type}(只允许 text/number/money/date/reference)`));
  if (typeof p?.required !== 'boolean') out.push(err(id, `属性 ${p?.name} 缺少 required`));
  if (p?.type === 'reference' && (typeof p.refType !== 'string' || !p.refType.trim())) out.push(err(id, `引用属性 ${p?.name} 缺少 refType`));
  return out;
};

/** 校验本体定义候选条目(与提交工具的字段规范一致)。返回错误列表,空数组 = 通过。 */
export function validateDefinitionEntries(entries) {
  const errors = [];
  for (const e of entries ?? []) {
    const id = String(e?.id ?? '?');
    if (!e || typeof e.id !== 'string') { errors.push(err(id, '缺少 id')); continue; }
    if (!KINDS.includes(e.kind)) { errors.push(err(id, 'kind 必须为 object/property/link/action')); continue; }
    if (!e.evidence || (Array.isArray(e.evidence) ? e.evidence.length === 0 : !String(e.evidence).trim())) { errors.push(err(id, '缺少数据依据 evidence')); continue; }
    const c = e.content ?? {};
    if (e.kind === 'object') {
      if (typeof c.name !== 'string' || !c.name.trim()) errors.push(err(id, '对象缺少名称'));
      if (!Array.isArray(c.properties)) { errors.push(err(id, '对象缺少 properties 数组')); }
      else { for (const p of c.properties) errors.push(...checkProperty(id, p)); }
    } else if (e.kind === 'property') {
      if (typeof c.object !== 'string' || !c.object.trim()) errors.push(err(id, '属性条目缺少所属对象 object'));
      errors.push(...checkProperty(id, c.property));
    } else if (e.kind === 'link') {
      if (typeof c.name !== 'string' || !c.name.trim()) errors.push(err(id, '关系缺少名称'));
      if (typeof c.from !== 'string' || typeof c.to !== 'string' || !c.from.trim() || !c.to.trim()) errors.push(err(id, '关系缺少端点 from/to'));
      if (!CARDINALITIES.includes(c.cardinality)) errors.push(err(id, `关系基数无效:${c.cardinality}(只允许 1:1/1:N/N:M)`));
    } else if (e.kind === 'action') {
      if (typeof c.name !== 'string' || !c.name.trim()) errors.push(err(id, '动作缺少名称'));
      if (typeof c.objectType !== 'string' || !c.objectType.trim()) errors.push(err(id, '动作缺少作用对象 objectType'));
      if (!Array.isArray(c.params)) { errors.push(err(id, '动作缺少 params 数组')); }
      else { for (const p of c.params) errors.push(...checkProperty(id, p)); }
      if (!Array.isArray(c.checks)) errors.push(err(id, '动作缺少 checks 数组'));
      if (!LEVELS.includes(c.level)) errors.push(err(id, `动作等级无效:${c.level}(只允许 read/internal-write/external-effect)`));
      if (!Array.isArray(c.functions)) { errors.push(err(id, '动作缺少 functions 数组')); }
      else {
        for (const f of c.functions) {
          if (typeof f === 'string') { if (!FNS.includes(f)) errors.push(err(id, `动作函数无效:${f}`)); continue; }
          if (typeof f?.fn !== 'string' || !FNS.includes(f.fn)) { errors.push(err(id, `动作函数条目无效:${JSON.stringify(f)}`)); continue; }
          if (f.objectType !== undefined && typeof f.objectType !== 'string') errors.push(err(id, '函数条目的 objectType 必须是字符串'));
          if (f.idParam !== undefined && typeof f.idParam !== 'string') errors.push(err(id, '函数条目的 idParam 必须是字符串'));
          if (f.props !== undefined && (typeof f.props !== 'object' || f.props === null || Array.isArray(f.props))) errors.push(err(id, '函数条目的 props 必须是对象'));
        }
      }
    }
  }
  return errors;
}

/** 从候选条目构建本体定义(供导入校验与验收测试使用)。 */
export function buildDefinitionFromEntries(entries) {
  return {
    objects: (entries ?? []).filter(e => e.kind === 'object').map(e => e.content),
    links: (entries ?? []).filter(e => e.kind === 'link').map(e => e.content),
    actions: (entries ?? []).filter(e => e.kind === 'action').map(e => e.content),
  };
}

const parseHeader = (csv) => {
  const i = csv.indexOf('\n');
  const h = i < 0 ? csv : csv.slice(0, i);
  return h.split(',').map(s => s.trim());
};

/** 载入场景数据文件:先校验条目,再逐文件导入(列名与属性名一致,id 列除外)。 */
export async function loadScenarioFiles(scenarioDir, storage, entries) {
  const errors = validateDefinitionEntries(entries).map(reason => ({ file: 'ontology-candidates.json', reason }));
  const def = buildDefinitionFromEntries(entries);
  const imports = [];
  for (const spec of SCENARIO_SPEC) {
    let csv = '';
    try { csv = await readFile(join(scenarioDir, 'data', spec.file), 'utf8'); } catch { errors.push({ file: spec.file, reason: '文件缺失' }); continue; }
    const mapping = {};
    for (const h of parseHeader(csv)) if (h && h !== 'id') mapping[h] = h;
    const result = await importCsv(csv, mapping, storage, spec.objectType, def);
    imports.push({ objectType: spec.objectType, result });
    for (const e of result.errors) errors.push({ file: spec.file, line: e.line, reason: e.reason });
  }
  return { entries, imports, errors };
}

/** 载入前预检(不写任何数据):条目校验 + 数据文件可读性。全过再执行载入。 */
export async function preflightScenario(scenarioDir, entries) {
  const errors = validateDefinitionEntries(entries).map(reason => ({ file: 'ontology-candidates.json', reason }));
  for (const spec of SCENARIO_SPEC) {
    try { await readFile(join(scenarioDir, 'data', spec.file), 'utf8'); } catch { errors.push({ file: spec.file, reason: '文件缺失' }); }
  }
  return { errors };
}
