/** 工作台视图模型(纯函数):把平台快照整理成页面可渲染的结构。 */
export const LEVEL_TEXT = { read: '只读', 'internal-write': '内部写', 'external-effect': '外部效果' };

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