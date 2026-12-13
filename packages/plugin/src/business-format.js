/** 工具结果与错误的业务化表述(纯函数)。禁止向用户透出 JSON 结构与英文错误串。 */

const LABELS = { amount: '金额', name: '名称', owner: '负责人', country: '国家', customer: '客户' };
const rowText = (r) => {
  const parts = Object.entries(r.props ?? {}).map(([k, v]) => `${LABELS[k] ?? k} ${v}`);
  return parts.length > 0 ? `(${r.id}:${parts.join(',')})` : r.id;
};

export function formatQuery(objectType, value) {
  if (value?.found === false) return `查询「${objectType}」:未找到该记录。`;
  if (value?.found === true && value.instance) return `查询「${objectType}」:找到记录 ${rowText(value.instance)}。`;
  const rows = value?.rows ?? [];
  if (rows.length === 0) return `查询「${objectType}」:没有记录(可能尚未录入数据,或你的角色不可见)。`;
  const lines = rows.map((r, i) => `第 ${i + 1} 条 ${rowText(r)}`).join(';');
  return `查询「${objectType}」:共 ${rows.length} 条记录。${lines}。`;
}

const statusText = (s) => ({ pending: '待批准', approved: '已批准', rejected: '已驳回', expired: '已过期(无人应答)', revoked: '已撤销', executing: '执行中', succeeded: '执行成功', failed: '执行失败', disposed: '已处置' })[s] ?? s;

export function formatCandidates(value) {
  const list = value?.candidates ?? [];
  if (list.length === 0) return '当前没有候选操作。';
  const lines = list.map((c, i) => `第 ${i + 1} 条:动作「${c.action}」(${statusText(c.status)}${c.hasEvidence ? '' : ',缺少数据依据'})`).join(';');
  return `候选操作共 ${value.count} 条。${lines}。审核请在批准提示中处理。`;
}

export function formatSubmit(value) {
  const outcomeText = { 'allowed-once': '已批准', rejected: '已驳回', unavailable: '无人应答,候选保留待确认', cancelled: '已取消' }[value?.outcome] ?? value?.outcome;
  const exec = value?.execution ? `,执行${value.execution === 'succeeded' ? '成功' : value.execution}` : '';
  return `候选已提交(${outcomeText})${exec}。`;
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

export function formatAudit(rows) {
  if (!rows?.length) return '没有审计记录。';
  const layerText = { proposal: '提案', decision: '决策', execution: '执行' };
  const lines = rows.map((r, i) => {
    const who = r.actor ? `由 ${r.actor}` : '';
    const detail = r.detail && typeof r.detail === 'object' ? JSON.stringify(r.detail) : '';
    return `第 ${i + 1} 条:${layerText[r.layer] ?? r.layer}${who} 于 ${r.at}${detail ? `,内容:${detail}` : ''}`;
  });
  return `审计记录共 ${rows.length} 条。${lines.join(';')}。${rows.some(r => r.gap) ? '注:部分记录存在缺口,已如实标注。' : ''}`;
}

export function businessError(e) {
  const msg = String(e?.message ?? e);
  if (e?.name === 'PermissionError') return `权限不足:你没有批准该动作的权限(撤销同样受限)。(${msg})`;
  if (msg.includes('no evidence')) return '缺少数据依据:该候选没有附数据依据,无法确认。';
  if (msg.includes('reason')) return '驳回/撤销必须填写原因。';
  if (msg.includes('validation failed')) return `校验未通过,候选已被阻止:${msg}`;
  if (e?.name === 'StateError') return `操作顺序有误:候选当前状态不允许此操作。(${msg})`;
  if (msg.includes('no such action')) return '本体中没有这个动作,请先提交该动作的定义候选。';
  if (msg.includes('field') || msg.includes('字段')) return `提交内容不符合规范:${msg}`;
  return `操作失败:${msg}`;
}
