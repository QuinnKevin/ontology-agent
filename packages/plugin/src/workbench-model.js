/** 工作台视图模型(纯函数):把平台快照整理成页面可渲染的结构。 */
export const LEVEL_TEXT = { read: '只读', 'internal-write': '内部写', 'external-effect': '外部效果' };
export const STATUS_TEXT = { pending: '待批准', approved: '已批准', rejected: '已驳回', expired: '已过期', revoked: '已撤销', executing: '执行中', succeeded: '执行成功', failed: '执行失败', disposed: '已处置' };

/** 审核队列四分类:待处理 / 我提交的 / 已过期 / 已处置(历史)。 */
export function classifyCandidates(candidates, currentRole) {
  const list = candidates ?? [];
  const pending = list.filter(c => c.status === 'pending');
  const mine = list.filter(c => c.owner === currentRole);
  const expired = list.filter(c => c.status === 'expired');
  const disposed = list.filter(c => ['succeeded', 'failed', 'rejected', 'revoked', 'disposed'].includes(c.status));
  return { pending, mine, expired, disposed };
}

export function buildWorkbenchModel(snap) {
  const ontology = snap?.ontology ?? {};
  const objects = (ontology.objects ?? []).map(o => ({
    name: o.name,
    displayName: o.displayName ?? o.name,
    visibleRoles: o.visibleRoles ?? [],
    properties: (o.properties ?? []).map(p => ({
      name: p.name,
      displayName: p.displayName ?? p.name,
      type: p.type,
      required: !!p.required,
      sourceColumn: p.sourceColumn ?? '',
      allowedValues: p.allowedValues ?? [],
    })),
  }));
  const links = (ontology.links ?? []).map(l => ({ name: l.name, from: l.from, to: l.to, cardinality: l.cardinality }));
  const actions = (ontology.actions ?? []).map(a => ({
    name: a.name,
    objectType: a.objectType,
    level: a.level,
    levelText: LEVEL_TEXT[a.level] ?? a.level,
    approvalRoles: a.approvalRoles ?? [],
    affected: a.affected ?? [],
    preconditions: a.preconditions ?? [],
  }));
  return {
    objects,
    links,
    actions,
    pendingDefinitions: snap?.pending_definitions ?? [],
    candidates: snap?.candidates ?? [],
    currentRole: snap?.current_role ?? '',
    mode: snap?.mode ?? '',
  };
}