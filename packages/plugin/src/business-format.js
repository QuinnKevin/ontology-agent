/** 工具结果与错误的业务化表述(纯函数)。禁止向用户透出 JSON 结构与英文错误串。 */

const LABELS = { amount: '金额', amount_usd: '金额', name: '名称', owner: '负责人', country: '国家', customer: '客户', order: '订单', invoice: '发票', payment: '收款', inquiry: '询盘', quotation: '报价', status: '状态', contact: '联系人', product: '产品', supplier: '供应商', 'order-line': '订单行', 'purchase-order': '采购单', 'packing-list': '箱单', 'quotation-line': '报价行', shipment: '出运单', reconciliation: '核销', expense: '费用', document: '单据', contact_email: '邮箱', email: '邮箱', sku: '货号', unit_price: '单价', currency: '币种', customer_id: '客户', product_id: '产品', order_id: '订单', supplier_id: '供应商', quotation_id: '报价单', inquiry_id: '询盘', shipment_id: '出运单', payment_id: '收款单', item_id: '行号', quantity: '数量', incoterm: '贸易术语', valid_until: '有效期', received_at: '收到日期', received_date: '收到日期', gross_weight: '毛重', order_no: '订单号', quote_no: '报价单号', shipment_no: '出运单号', payment_no: '收款单号', recon_id: '核销编号', statement_no: '对账单号', bl_no: '提单号', customs_decl_no: '报关单号', bank_ref_no: '银行水单号', payment_type: '收款类型', payment_method: '收款方式', client_slip_date: '客户水单日期', bank_credit_date: '银行到账日期', verified: '已核验', note: '备注', period: '账期', invoice_amount_usd: '发票金额', received_amount_usd: '已收金额', balance_usd: '余额', reconciled_date: '核销日期', total_amount_usd: '总金额', discount_rate: '折扣率', approved_by: '批准人', validity_days: '有效天数', issue_date: '签发日期', deposit_ratio: '定金比例', deposit_amount_usd: '定金金额', balance_amount_usd: '尾款余额', order_date: '下单日期', delivery_date: '交期', credit_days: '账期天数', port_of_loading: '装运港', port_of_destination: '目的港', etd: '预计离港', eta: '预计到港', vessel: '船名', gross_weight_kg: '毛重', volume_cbm: '体积', container_info: '集装箱信息', unit_price_usd: '单价', line_amount_usd: '行金额', target_price_usd: '目标价', source_channel: '来源渠道', customer_name: '客户名称', product_name: '产品名称', unit: '单位', moq: '起订量', hs_code: 'HS编码', country_code: '国家代码', name_cn: '中文名', name_en: '英文名', currency_code: '币种代码', term_code: '条款代码', description: '说明', meaning: '含义', criteria: '标准', allowed_payment_terms: '允许付款方式', status_code: '状态代码', category_code: '分类代码', credit_limit_usd: '信用额度', customer_level: '客户等级', preferred_payment_term: '默认付款方式', default_currency: '默认币种', created_at: '创建时间', payment_term: '付款方式', incoterm_code: '贸易术语', country: '国家', currency: '币种', 'customer-level': '客户等级', 'order-status': '订单状态', 'payment-term': '付款方式', 'product-category': '产品分类' };
/** 从本体抽取展示名:对象名与属性名的 displayName 优先,其次平台默认标签。 */
export function buildLabelMap(ontology) {
  const map = {};
  for (const o of ontology?.objects ?? []) {
    if (o.displayName) map[o.name] = o.displayName;
    for (const p of o.properties ?? []) if (p.displayName) map[p.name] = p.displayName;
  }
  return map;
}

const labelOf = (key, labels) => labels?.[key] ?? LABELS[key] ?? key;

const rowText = (r, labels) => {
  const parts = Object.entries(r.props ?? {}).filter(([k]) => LABELS[k] !== undefined || labels?.[k] !== undefined).map(([k, v]) => `${labelOf(k, labels)} ${v}`);
  return parts.length > 0 ? `(${r.id}:${parts.join(',')})` : r.id;
};

export function formatQuery(objectType, value, labels) {
  if (value?.found === false) return `查询「${labelOf(objectType, labels)}」:未找到该记录。`;
  if (value?.found === true && value.instance) return `查询「${labelOf(objectType, labels)}」:找到记录 ${rowText(value.instance, labels)}。`;
  const rows = value?.rows ?? [];
  if (rows.length === 0) return `查询「${labelOf(objectType, labels)}」:没有记录(可能尚未录入数据,或你的角色不可见)。`;
  const lines = rows.map((r, i) => `第 ${i + 1} 条 ${rowText(r, labels)}`).join(';');
  return `查询「${labelOf(objectType, labels)}」:共 ${rows.length} 条记录。${lines}。`;
}

const statusText = (s) => ({ pending: '待批准', approved: '已批准', rejected: '已驳回', expired: '已过期(无人应答)', revoked: '已撤销', executing: '执行中', succeeded: '执行成功', failed: '执行失败', disposed: '已处置' })[s] ?? s;

export function formatCandidates(value) {
  const list = value?.candidates ?? [];
  if (list.length === 0) return '当前没有候选操作。';
  const lines = list.map((c, i) => `第 ${i + 1} 条:动作「${c.action}」(${statusText(c.status)}${c.hasEvidence ? '' : ',缺少数据依据'})`).join(';');
  return `候选操作共 ${value.count} 条。${lines}。审核请在批准提示中处理。`;
}

const changeText = (changes, params) => (changes ?? []).map(ch => {
  if (ch.fn === 'create-instance') {
    const src = ch.props ?? params ?? {};
    const propsText = Object.entries(src).filter(([k]) => k !== 'id' && LABELS[k] !== undefined).map(([k, v]) => `${LABELS[k]} ${v}`).join(',');
    return `创建了 ${LABELS[ch.objectType] ?? ch.objectType} 实例 ${ch.id}${propsText ? `(${propsText})` : ''}`;
  }
  if (ch.fn === 'update-instance' || ch.fn === 'state-transition') {
    const propsText = Object.entries(ch.props ?? {}).filter(([k]) => LABELS[k] !== undefined).map(([k, v]) => `${LABELS[k]} ${v}`).join(',');
    return `更新了${LABELS[ch.objectType] ?? ch.objectType} ${ch.id}${propsText ? `(${propsText})` : ''}`;
  }
  return `${ch.fn} ${ch.objectType} ${ch.id}`;
}).join(';');

export function formatSubmit(value, params) {
  if (value?.note) return `候选已提交(待处理):${value.note}`;
  if (value?.status === 'pending' && value?.candidate_id) return `候选已提交(待处理):编号 ${value.candidate_id}。审批非即时,批准后执行。`;
  const outcomeText = { 'allowed-once': '已批准', rejected: '已驳回', unavailable: '无人应答,候选保留待确认', cancelled: '已取消' }[value?.outcome] ?? value?.outcome;
  const exec = value?.execution === 'succeeded' ? `执行成功:${changeText(value?.changes, params)}` : value?.execution === 'failed' ? '执行失败,已转入人工处理' : '';
  return `候选已提交(${outcomeText})${exec ? ', ' + exec : ''}。`;
}

export function formatDefinitions(value) {
  const o = value?.ontology;
  const objs = (o?.objects ?? []).map(x => `${x.name}(${(x.properties ?? []).map(p => p.name).join('/') || '无属性'})`).join('、');
  const acts = (o?.actions ?? []).map(a => a.name).join('、');
  const links = (o?.links ?? []).map(l => `${l.from}→${l.to}`).join('、');
  const pending = (value?.pending_definitions ?? []).length;
  return `当前本体:对象 ${objs || '无'};动作 ${acts || '无'};关系 ${links || '无'};待批定义 ${pending} 条。`;
}

const definitionErrorText = (raw) => String(raw).replace(/^unknown-property-field: ([^:]+): (\w+)\(允许:([^)]*)\)$/, (m, where, key, allowed) => `属性「${where}」的字段 ${key} 不被平台识别,允许的字段:${allowed}`).replace(/^unknown-object-field: ([^:]+): (\w+)\(允许:([^)]*)\)$/, (m, name, key, allowed) => `对象「${name}」的字段 ${key} 不被平台识别,允许的字段:${allowed}`).replace(/^unknown-action-field: ([^:]+): (\w+)\(允许:([^)]*)\)$/, (m, name, key, allowed) => `动作「${name}」的字段 ${key} 不被平台识别,允许的字段:${allowed}`).replace(/^invalid-check: (\S+)/, (m, name) => `动作「${name}」的校验规则格式不合法:checks 每条必须用 { kind:"equals", left, right } 或 { kind:"in-range", field, min?, max? } 结构`).replace(/^invalid-function: (\S+)/, (m, name) => `动作「${name}」的执行函数条目格式不合法,请按工具说明中的 functions 规范重写`).replace(/^invalid-precondition: (\S+)/, (m, name) => `动作「${name}」的前置条件格式不合法:需 { objectType, idParam, field, in }`);

export function formatDefinitionSubmit(value) {
  const outcomeText = { 'allowed-once': '已批准', rejected: '已驳回', unavailable: '无人应答,候选保留待确认', cancelled: '已取消' }[value?.outcome] ?? value?.outcome;
  const ids = (value?.proposed_ids ?? []).length;
  const errs = value?.errors ?? [];
  return `已提交 ${ids} 条本体定义候选(${outcomeText})。${errs.length > 0 ? `校验问题:${errs.map(definitionErrorText).join(';')}` : ''}`;
}

export function formatDefinitionReview(value) {
  const reviewed = (value?.reviewed ?? []).filter(r => r.status === 'accepted' || r.status === 'rejected' || r.status === 'modified').length;
  const errs = value?.errors ?? [];
  if (errs.length > 0) return `审核未生效:${errs.map(definitionErrorText).join(';')}。请修正候选内容后重新提交,再审核。`;
  return `已审核 ${reviewed} 条定义候选并生效。`;
}

export function formatPreview(value) {
  const tables = value?.tables ?? [];
  if (tables.length === 0) return '数据源中没有可预览的表。';
  const lines = tables.map(t => {
    const cols = (t.columns ?? []).map(c => `${c.name}(${c.type})`).join('、');
    const samples = (t.sample ?? []).join(' | ');
    return `${t.table}表:字段 ${cols}${samples ? `;样本:${samples}` : ''}`;
  });
  const note = value?.domainNote ? `领域说明:${value.domainNote}` : '';
  return `数据源共 ${tables.length} 张表。以下为表名与列名的原始字段名(建模请逐字使用,不要翻译):${lines.join(';')}。${note}`;
}

export function formatScenarioLoad(value) {
  if (value?.mode === 'reset') return value?.reset_done ? '演示数据已清空,平台回到空状态。' : '清空未完成。';
  if (value?.mode === 'preview') return formatPreview(value);
  if (value?.mode === 'import') {
    if (value?.outcome === 'failed' || value?.outcome === 'blocked') return `数据导入未完成:${(value?.errors ?? []).map(e => e.reason).join(';')}。${value?.cleared === false ? '平台数据未受影响,可修正后重试。' : '平台数据已被清空,可重新导入。'}`;
    const imported = (value?.imports ?? []).map(i => `${LABELS[i.objectType] ?? i.objectType} ${i.result?.imported ?? 0} 条`).join('、');
    return `演示数据已导入:${imported}。`;
  }
  const imports = value?.imports ?? [];
  const imported = imports.map(i => `${LABELS[i.objectType] ?? i.objectType} ${i.result?.imported ?? 0} 条`).join('、');
  const errors = value?.errors ?? [];
  const ids = (value?.ids ?? []).length;
  const outcomeText = { 'allowed-once': '已批准', rejected: '已驳回', unavailable: '无人应答,候选保留待确认', blocked: '载入未完成', failed: '载入未完成', cancelled: '已取消' }[value?.outcome] ?? value?.outcome;
  const errText = errors.length > 0 ? `载入问题:${errors.map(e => e.reason).join(';')}` : '';
  if (value?.outcome === 'failed' || value?.outcome === 'blocked') return `载入未完成:${errText}。${value?.cleared === false ? '平台数据未受影响,可修正后重试。' : '平台数据已被清空,可重新载入。'}`;
  return `场景包已载入:导入${imported};已提交本体定义候选 ${ids} 条(${outcomeText})${errText ? ';' + errText : ''}。`;
}

const detailText = (r) => {
  const d = r.detail ?? {};
  if (r.layer === 'proposal') {
    const paramsText = Object.entries(d.params ?? {}).filter(([k]) => LABELS[k] !== undefined).map(([k, v]) => `${LABELS[k]} ${v}`).join(',');
    const evText = (d.evidence ?? []).map(e => e.ref).join('、');
    return `动作「${d.action ?? '未知'}」,理由:${d.reasoning ?? '无'}${paramsText ? `,参数:${paramsText}` : ''}${evText ? `,依据:${evText}` : ''}`;
  }
  if (r.layer === 'decision') {
    if (d.decision === 'approve') return '批准';
    if (d.decision === 'reject') return `驳回(原因:${d.reason ?? '未填'})`;
    if (d.before !== undefined || d.after !== undefined) return '本体定义调整(改前改后已留痕)';
    return '已记录';
  }
  if (r.layer === 'execution') {
    const aff = (d.affected ?? []).map(a => `${LABELS[a.objectType] ?? a.objectType} ${a.id}`).join('、');
    return changeText(d.changes, d.params) + (aff ? `,影响对象:${aff}` : '');
  }
  return '';
};
const timeText = (at) => { try { return new Date(at).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' }); } catch { return at; } };

export function formatAudit(rows) {
  if (!rows?.length) return '没有审计记录。';
  const layerText = { proposal: '提案', decision: '决策', execution: '执行' };
  const lines = rows.map((r, i) => {
    const who = r.actor ? `,操作人 ${r.actor}` : '';
    return `第 ${i + 1} 条:${layerText[r.layer] ?? r.layer}${who},时间 ${timeText(r.at)}:${detailText(r)}`;
  });
  return `审计记录共 ${rows.length} 条。${lines.join(';')}。${rows.some(r => r.gap) ? '注:部分记录存在缺口,已如实标注。' : ''}`;
}

const CODE_MAP = [
  [/no evidence|requires evidence/, '缺少数据依据:该候选没有附数据依据,无法确认。'],
  [/validation failed/, '校验未通过:候选内容与业务规则不一致,已阻止提交,请修正后重试。'],
  [/instance not found/, '要更新的记录不存在:请先查询确认记录编号后再试。'],
  [/requires a reason|reason required/, '驳回/撤销必须填写原因。'],
  [/no such action/, '本体中没有这个动作,请先提交该动作的定义候选。'],
  [/duplicate-object/, '对象名称重复,请合并或改名后重新提交。'],
  [/link-endpoint-missing/, '关系引用的对象不存在,请先定义该对象。'],
  [/unknown-level/, '后果等级无效,只允许 read、internal-write、external-effect。'],
  [/invalid-property-type/, '属性类型无效,只允许 text、number、money、date、reference。'],
  [/action-object-missing/, '动作的作用对象未定义,请先定义该对象。'],
  [/字段错误|field/, '提交内容不符合字段规范,请按工具说明的格式重新提交。'],
];

export function formatEvidence(evidence, resolver) {
  const list = evidence ?? [];
  if (list.length === 0) return '';
  const texts = list.map(e => {
    const ref = String(e?.ref ?? '');
    const i = ref.indexOf(':');
    if (i > 0) {
      const t = ref.slice(0, i);
      const id = ref.slice(i + 1);
      const name = resolver ? resolver(t, id) : null;
      if (name) return `${LABELS[t] ?? t} ${name}`;
    }
    return ref;
  });
  return texts.join('、');
}

export async function resolveEvidence(evidence, svc, role) {
  const map = new Map();
  for (const e of evidence ?? []) {
    const ref = String(e?.ref ?? '');
    const i = ref.indexOf(':');
    if (i <= 0) continue;
    const t = ref.slice(0, i);
    const id = ref.slice(i + 1);
    try {
      const inst = await svc.get(t, id, role);
      if (inst) map.set(ref, String(inst.props?.name ?? inst.props?.customer_name ?? inst.props?.product_name ?? id));
    } catch { /* 查询失败则按原文回退 */ }
  }
  return map;
}

export const ROLE_LABELS = { sales: '业务员', manager: '主管', finance: '财务' };

export function formatRoleSwitch(value) {
  return `当前审批身份已切换为:${ROLE_LABELS[value?.role] ?? value?.role}。`;
}

export function businessError(e) {
  const msg = String(e?.message ?? e);
  if (e?.name === 'PermissionError') return '权限不足:当前身份没有批准该动作的权限,请切换身份后重试。';
  if (e?.name === 'StateError') return '操作顺序有误:候选当前状态不允许此操作。';
  if (e?.name === 'IdempotencyError') return '该操作已执行过,不会重复执行。';
  if (e?.name === 'ValidationError') {
    const i = msg.indexOf('[');
    if (i >= 0) {
      try {
        const diffs = JSON.parse(msg.slice(i));
        const parts = diffs.map(d => {
          if (d.rule === 'value-domain') {
            return `取值不在允许范围:当前 ${d.actual},只允许 ${d.expected}`;
          }
          if (d.rule === 'state-in') {
            if (d.actual === 'missing') return '目标对象不存在或状态为空,请先核对记录';
            return `状态不符:当前 ${d.actual},只允许 ${d.expected}`;
          }
          if (d.rule === 'equals' && (d.expected === 'value present' || d.actual === 'missing')) { const ref = d.missingRef ?? {}; const where = ref.source === 'instance' ? `单据实例(${ref.idParam ?? ref.id ?? ''})上的字段「${ref.prop ?? ''}」` : `参数「${ref.paramName ?? ''}」`; return `缺少可比较的数值:${where}取不到值(字段名与本体定义可能不一致);请先核对记录字段或修正定义`; }
          if (d.rule === 'equals' && d.expected !== undefined && d.actual !== undefined) return `数值不一致(应为 ${d.expected},实际 ${d.actual})`;
          if (d.rule === 'equals') return '数值不一致';
          if (d.rule === 'in-range' && (d.expected === 'value present' || d.actual === 'missing')) return '缺少可比较的数值,请先确认单据已存在';
          if (d.rule === 'in-range') return '数值超出允许范围';
          return '校验未通过';
        });
        if (parts.length > 0) return `校验未通过:${parts.join(';')}。已阻止提交,请修正后重试。`;
      } catch { /* fall through to generic mapping */ }
    }
  }
  for (const [re, text] of CODE_MAP) if (re.test(msg)) return text;
  return `操作失败:${msg}`;
}
