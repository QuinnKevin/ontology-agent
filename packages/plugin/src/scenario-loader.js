import { importCsv, FUNCTION_CATALOG } from '@ontology-agent/core';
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
const FNS = FUNCTION_CATALOG;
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

export const parseHeader = (csv) => {
  const i = csv.indexOf('\n');
  const h = (i < 0 ? csv : csv.slice(0, i)).replace(/^\uFEFF/, '');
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
/** demo-data 演示数据源(17 表:10 业务表 + 7 字典表);主键列名非字面 id。 */
export const DEMO_SPEC = [
  { file: 'customer.csv', objectType: 'customer', idColumn: 'customer_id' },
  { file: 'product.csv', objectType: 'product', idColumn: 'product_id' },
  { file: 'inquiry.csv', objectType: 'inquiry', idColumn: 'inquiry_id' },
  { file: 'quotation.csv', objectType: 'quotation', idColumn: 'quotation_id' },
  { file: 'quotation_item.csv', objectType: 'quotation-line', idColumn: 'item_id' },
  { file: 'sales_order.csv', objectType: 'order', idColumn: 'order_id' },
  { file: 'order_item.csv', objectType: 'order-line', idColumn: 'item_id' },
  { file: 'shipment.csv', objectType: 'shipment', idColumn: 'shipment_id' },
  { file: 'payment.csv', objectType: 'payment', idColumn: 'payment_id' },
  { file: 'reconciliation.csv', objectType: 'reconciliation', idColumn: 'recon_id' },
  { file: 'dim_country.csv', objectType: 'country', idColumn: 'country_code' },
  { file: 'dim_currency.csv', objectType: 'currency', idColumn: 'currency_code' },
  { file: 'dim_incoterm.csv', objectType: 'incoterm', idColumn: 'incoterm_code' },
  { file: 'dim_customer_level.csv', objectType: 'customer-level', idColumn: 'level_code' },
  { file: 'dim_order_status.csv', objectType: 'order-status', idColumn: 'status_code' },
  { file: 'dim_payment_term.csv', objectType: 'payment-term', idColumn: 'term_code' },
  { file: 'dim_product_category.csv', objectType: 'product-category', idColumn: 'category_code' },
];

const parseCreateTables = (sql) => {
  const tables = [];
  const re = /CREATE TABLE (\w+) \(([^;]+)\)/g;
  let m;
  while ((m = re.exec(sql))) {
    const name = m[1];
    const columns = [];
    for (const raw of m[2].split(/[,\n]\s*/)) {
      const line = raw.trim();
      if (!line) continue;
      const cm = /^(\w+)\s+([A-Z0-9]+)/i.exec(line);
      if (cm) columns.push({ name: cm[1], type: cm[2] });
    }
    tables.push({ name, columns });
  }
  return tables;
};

/** 预览数据源:读建表脚本与每张表前 2 行样本(只读,不写任何数据)。 */
export async function previewSource(sourceDir, spec = DEMO_SPEC) {
  const tables = [];
  let schemaText = '';
  try { schemaText = await readFile(join(sourceDir, '01-schema.sql'), 'utf8'); } catch { /* schema 缺失时仅按表头预览 */ }
  const schemaTables = parseCreateTables(schemaText);
  for (const specEntry of spec) {
    let csv = '';
    try { csv = await readFile(join(sourceDir, 'data', specEntry.file), 'utf8'); } catch { continue; }
    const header = parseHeader(csv);
    const lines = csv.split(/\r?\n/).filter(l => l.trim()).slice(1, 3);
    const st = schemaTables.find(t => t.name === specEntry.file.replace(/\.csv$/, ''));
    const columns = st ? st.columns : header.map(h => ({ name: h, type: 'TEXT' }));
    tables.push({ table: specEntry.objectType, file: specEntry.file, columns, sample: lines });
  }
  return tables;
}

/** 读取场景领域说明(domain-guide.md);缺失时返回空串。场景知识随场景包走,平台层不感知。 */
export async function readDomainGuide(sourceDir) {
  try { return await readFile(join(sourceDir, 'domain-guide.md'), 'utf8'); } catch { return ''; }
}

/** 按表头列结构匹配对象(名称无关):表头非主键列须被对象属性覆盖(属性名或 sourceColumn),同名对象仅在多个候选间优先。 */
export const matchObject = (def, header, idColumn, preferredName) => {
  const cols = header.filter(h => h && h !== idColumn);
  const candidates = (def?.objects ?? []).filter(o => {
    const names = new Set((o.properties ?? []).map(p => p.name));
    const sources = new Set((o.properties ?? []).map(p => p.sourceColumn).filter(Boolean));
    return cols.every(c => names.has(c) || sources.has(c));
  });
  return candidates.find(o => o.name === preferredName) ?? candidates[0] ?? null;
};

/** 表头列 → 对象属性映射:优先 sourceColumn,其次同名。 */
export const buildColumnMapping = (obj, header, idColumn) => {
  const mapping = {};
  for (const h of header) {
    if (!h || h === idColumn) continue;
    const p = (obj.properties ?? []).find(x => x.sourceColumn === h);
    mapping[h] = p ? p.name : h;
  }
  return mapping;
};

/** 按 demo-data 表结构导入数据(idColumn 为主键列;对象按列结构匹配)。 */
export async function importSource(sourceDir, storage, def, spec = DEMO_SPEC) {
  const errors = [];
  const imports = [];
  for (const specEntry of spec) {
    let csv = '';
    try { csv = await readFile(join(sourceDir, 'data', specEntry.file), 'utf8'); } catch { errors.push({ file: specEntry.file, reason: '文件缺失' }); continue; }
    const header = parseHeader(csv);
    const obj = matchObject(def, header, specEntry.idColumn, specEntry.objectType);
    if (!obj) { errors.push({ file: specEntry.file, reason: `未找到与列结构匹配的对象:该表列为 ${header.filter(h => h && h !== specEntry.idColumn).join('、')};请核对对象属性名与源表列名逐字一致` }); continue; }
    const mapping = buildColumnMapping(obj, header, specEntry.idColumn);
    const result = await importCsv(csv, mapping, storage, obj.name, def, specEntry.idColumn);
    imports.push({ objectType: obj.name, result });
    for (const e of result.errors) errors.push({ file: specEntry.file, line: e.line, reason: e.reason });
  }
  return { imports, errors };
}
