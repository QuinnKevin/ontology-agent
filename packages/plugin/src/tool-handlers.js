/** 四个 agent 工具的执行函数:纯函数,单测入口。角色由调用方传入。 */
export const TOOL_NAMES = ['ontology_query', 'ontology_submit_candidate', 'ontology_list_candidates', 'ontology_propose_definition', 'ontology_load_scenario', 'ontology_switch_role'];

export async function handleQuery(args, svc, role) {
  if (args.instance_id) {
    const row = await svc.get(args.object_type, args.instance_id, role);
    return row === null ? { found: false } : { found: true, instance: row };
  }
  const rows = await svc.query(args.object_type, args.filter ?? {}, role);
  return { count: rows.length, rows };
}

export async function handleSubmitCandidate(args, svc) {
  const id = await svc.propose({
    action: args.action, params: args.params ?? {}, evidence: args.evidence ?? [], reasoning: args.reasoning ?? '',
  });
  return { candidate_id: id, status: 'pending', note: '候选已提交,等待用户在审核界面确认;你无权执行' };
}

/** 工作台快照(只读):本体、实例数据(按当前身份过滤)、待批定义、待批候选、当前身份与模式、审计。 */
export async function buildSnapshot(svc) {
  await svc.ready();
  const ontology = await svc.loadOntology();
  const data = [];
  for (const o of ontology?.objects ?? []) {
    const rows = await svc.query(o.name, {}, svc.currentRole);
    data.push({ objectType: o.name, count: rows.length, rows: rows.slice(0, 20) });
  }
  return {
    ontology,
    data,
    pending_definitions: await svc.listDefinitionProposals(),
    candidates: await svc.listCandidates(),
    current_role: svc.currentRole,
    mode: svc.mode,
    audit: (await svc.auditQuery({})).slice(-50),
  };
}

export async function handleGetCandidate(svc, id) {
  await svc.ready();
  const c = (await svc.listCandidates()).find(x => x.id === id);
  if (!c) throw new Error(`候选不存在:${id}`);
  return c;
}

export async function handleListCandidates(args, svc) {
  const all = await svc.listCandidates();
  const list = all.map(c => ({ id: c.id, action: c.action, status: c.status, level: c.level, createdAt: c.createdAt, hasEvidence: (c.evidence?.length ?? 0) > 0 }));
  return { count: list.length, candidates: list };
}

export async function handleProposeDefinition(args, svc) {
  return { proposed_ids: await svc.proposeDefinitions(args.entries ?? []) };
}

/** 审批结果 → 候选状态迁移(纯函数)。outcome 为 DSH 审批缝隙的四类结果。 */
export async function applyApproval(svc, candidateId, role, outcome, reason) {
  if (outcome === 'allowed-once') { await svc.approve(candidateId, role); return { candidate_id: candidateId, outcome, status: 'approved' }; }
  if (outcome === 'rejected') { await svc.reject(candidateId, role, reason || 'user rejected'); return { candidate_id: candidateId, outcome, status: 'rejected' }; }
  return { candidate_id: candidateId, outcome, status: 'pending', note: '无人应答或已取消,候选保持待确认' };
}

/** 依据预检:空依据返回业务话拒绝文本,否则返回 null。 */
export function checkEvidence(evidence) {
  if (!Array.isArray(evidence) || evidence.length === 0) {
    return { status: 'rejected', note: '缺少数据依据,无法提交候选。请补充依据(如引用订单或客户)后重新提交。' };
  }
  return null;
}
