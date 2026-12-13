/** 工具结果与错误的业务化表述(纯函数)。禁止向用户透出 JSON 结构与英文错误串。 */

const LABELS = { amount: '金额', name: '名称', owner: '负责人', country: '国家', customer: '客户', order: '订单', invoice: '发票', payment: '收款', inquiry: '询盘', quotation: '报价', status: '状态', contact: '联系人', product: '产品', supplier: '供应商', 'order-line': '订单行', 'purchase-order': '采购单', 'packing-list': '箱单', contact_email: '邮箱', email: '邮箱', sku: '货号', unit_price: '单价', currency: '币种', customer_id: '客户', product_id: '产品', order_id: '订单', supplier_id: '供应商', quotation_id: '报价单', quantity: '数量', incoterm: '贸易术语', valid_until: '有效期', received_at: '收到日期', gross_weight: '毛重' };
const rowText = (r) => {
  const parts = Object.entries(r.props ?? {}).map(([k, v]) => `${LABELS[k] ?? k} ${v}`);
  return parts.length > 0 ? `(${r.id}:${parts.join(',')})` : r.id;
};

export function formatQuery(objectType, value) {
  if (value?.found === false) return `查询「${LABELS[objectType] ?? objectType}」:未找到该记录。`;
  if (value?.found === true && value.instance) return `查询「${LABELS[objectType] ?? objectType}」:找到记录 ${rowText(value.instance)}。`;
  const rows = value?.rows ?? [];
  if (rows.length === 0) return `查询「${LABELS[objectType] ?? objectType}」:没有记录(可能尚未录入数据,或你的角色不可见)。`;
  const lines = rows.map((r, i) => `第 ${i + 1} 条 ${rowText(r)}`).join(';');
  return `查询「${LABELS[objectType] ?? objectType}」:共 ${rows.length} 条记录。${lines}。`;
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
    const paramsText = Object.entries(params ?? {}).filter(([k]) => k !== 'id').map(([k, v]) => `${LABELS[k] ?? k} ${v}`).join(',');
    return `创建了 ${LABELS[ch.objectType] ?? ch.objectType} 实例 ${ch.id}${paramsText ? `(${paramsText})` : ''}`;
  }
  if (ch.fn === 'update-instance') {
    const propsText = Object.entries(ch.props ?? {}).map(([k, v]) => `${LABELS[k] ?? k} ${v}`).join(',');
    return `更新了${LABELS[ch.objectType] ?? ch.objectType} ${ch.id}${propsText ? `(${propsText})` : ''}`;
  }
  return `${ch.fn} ${ch.objectType} ${ch.id}`;
}).join(';');

export function formatSubmit(value, params) {
  if (value?.note) return value.note;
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

export function formatDefinitionSubmit(value) {
  const outcomeText = { 'allowed-once': '已批准', rejected: '已驳回', unavailable: '无人应答,候选保留待确认', cancelled: '已取消' }[value?.outcome] ?? value?.outcome;
  const ids = (value?.proposed_ids ?? []).length;
  const errs = value?.errors ?? [];
  return `已提交 ${ids} 条本体定义候选(${outcomeText})。${errs.length > 0 ? `校验问题:${errs.join(';')}` : ''}`;
}

export function formatScenarioLoad(value) {
  if (value?.mode === 'reset') return value?.reset_done ? '演示数据已清空,平台回到空状态。' : '清空未完成。';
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
    const paramsText = Object.entries(d.params ?? {}).map(([k, v]) => `${LABELS[k] ?? k} ${v}`).join(',');
    const evText = (d.evidence ?? []).map(e => e.ref).join('、');
    return `动作「${d.action ?? '未知'}」,理由:${d.reasoning ?? '无'}${paramsText ? `,参数:${paramsText}` : ''}${evText ? `,依据:${evText}` : ''}`;
  }
  if (r.layer === 'decision') {
    if (d.decision === 'approve') return '批准';
    if (d.decision === 'reject') return `驳回(原因:${d.reason ?? '未填'})`;
    if (d.before !== undefined || d.after !== undefined) return '本体定义调整(改前改后已留痕)';
    return '已记录';
  }
  if (r.layer === 'execution') return changeText(d.changes, d.params);
  return '';
};
const timeText = (at) => { try { return new Date(at).toLocaleString('zh-CN', { hour12: false }); } catch { return at; } };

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

export function businessError(e) {
  const msg = String(e?.message ?? e);
  if (e?.name === 'PermissionError') return '权限不足:你没有批准该动作的权限,请联系有权限的人处理。';
  if (e?.name === 'StateError') return '操作顺序有误:候选当前状态不允许此操作。';
  if (e?.name === 'IdempotencyError') return '该操作已执行过,不会重复执行。';
  if (e?.name === 'ValidationError') {
    const i = msg.indexOf('[');
    if (i >= 0) {
      try {
        const diffs = JSON.parse(msg.slice(i));
        const parts = diffs.map(d => {
          if (d.rule === 'equals' && (d.expected === 'value present' || d.actual === 'missing')) return '缺少可比较的数值,请先确认单据已存在';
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
