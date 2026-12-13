/** 四个 agent 工具的执行函数:纯函数,单测入口。角色由调用方传入。 */
export const TOOL_NAMES = ['ontology_query', 'ontology_submit_candidate', 'ontology_list_candidates', 'ontology_propose_definition', 'ontology_load_scenario', 'ontology_switch_role'];
import { randomUUID } from 'node:crypto';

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

/**
 * 构造一条最小的用户文本消息(唯一 id 字符串 + 用户消息体),供 inbox 投递。
 * 形状依据 @deepseek-ai/dsh-llm 的 UserMessage:role:'user'、source:{kind:'user'}、
 * content:[{type:'text',text}]、唯一 id;与 dsh-api-session-controller 里
 * createUserMessage({ content, source: { kind: 'user' } }) 的构造一致。
 */
export function buildNotifyMessage(text) {
  return {
    id: randomUUID(),
    role: 'user',
    source: { kind: 'user' },
    content: [{ type: 'text', text: String(text) }],
  };
}

/**
 * 向提交方会话投递审批结果通知。宿主侧通道参考 dsh-schedule/lib/index.js 的
 * send():live loop agent 的 agent.followup(message) 会把消息作为该会话的下一个
 * 用户输入投递并立刻唤醒 agent 起新轮(定时任务即靠它自动运行);followup 不存在时
 * 退回 agent.inbox.splice('next-turn',0,0,[message])(durable 入队)。
 * 同会话保护:提交方会话与审批方会话相同时跳过(避免自扰);审批方会话取不到时
 * 传 undefined 即跳过该保护。任何形状/异常问题都不能影响审批主流程:一律吞掉。
 * @returns 是否真正投递。
 */
export function notifySubmitter(agentsLookup, sessionId, text, approverSessionId) {
  try {
    if (!sessionId || typeof sessionId !== 'string' || !text) return false;
    if (approverSessionId != null && sessionId === approverSessionId) return false;
    const agent = typeof agentsLookup === 'function' ? agentsLookup(sessionId) : undefined;
    if (!agent) return false;
    const message = buildNotifyMessage(text);
    if (typeof agent.followup === 'function') { agent.followup(message); return true; }
    if (typeof agent.inbox?.splice === 'function') { agent.inbox.splice('next-turn', 0, 0, [message]); return true; }
    return false;
  } catch { return false; }
}

/**
 * 通知合并器(纯函数,无宿主依赖):同一提交方会话在 windowMs 窗口内的全部通知
 * 合并为一条发送——窗口到点只发送已入队的部分(每行一条,前缀「- 」),之后
 * 新到达自动开新窗、再发一条;不同会话各自独立窗口与计时。每次 queue 重新
 * 启动该会话的计时器(滑动窗口)。send 的签名与 notifySubmitter 一致:
 * (sessionId, text) => void。dispose() 清理全部计时器并丢弃待发内容。
 */
export function createNotifyCoalescer(send, windowMs = 20_000) {
  const pending = new Map();
  const timers = new Map();
  let disposed = false;
  const flush = (sessionId) => {
    timers.delete(sessionId);
    const lines = pending.get(sessionId);
    if (!lines || lines.length === 0) return;
    pending.delete(sessionId);
    const combined = lines.map((t) => '- ' + t).join('\n');
    try { send(sessionId, combined); } catch { /* 通知失败不影响审批主流程 */ }
  };
  return {
    queue(sessionId, text) {
      if (disposed || !sessionId || typeof sessionId !== 'string' || !text) return;
      const lines = pending.get(sessionId) ?? [];
      lines.push(String(text));
      pending.set(sessionId, lines);
      const existing = timers.get(sessionId);
      if (existing) clearTimeout(existing);
      timers.set(sessionId, setTimeout(() => flush(sessionId), windowMs));
    },
    dispose() {
      disposed = true;
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      pending.clear();
    },
  };
}

/** 审批结果 → 候选状态迁移(纯函数)。outcome 为 DSH 审批缝隙的四类结果。 */
export async function applyApproval(svc, candidateId, role, outcome, reason, notify) {
  if (outcome === 'allowed-once') {
    await svc.approve(candidateId, role);
    const c = (await svc.listCandidates()).find(x => x.id === candidateId);
    if (typeof notify === 'function') notify(c?.submitterSession, `你在本体工作台提交的候选 ${candidateId} 已被批准`);
    return { candidate_id: candidateId, outcome, status: 'approved' };
  }
  if (outcome === 'rejected') {
    const r = reason || 'user rejected';
    await svc.reject(candidateId, role, r);
    const c = (await svc.listCandidates()).find(x => x.id === candidateId);
    if (typeof notify === 'function') notify(c?.submitterSession, `你在本体工作台提交的候选 ${candidateId} 已被驳回:${r}`);
    return { candidate_id: candidateId, outcome, status: 'rejected' };
  }
  return { candidate_id: candidateId, outcome, status: 'pending', note: '无人应答或已取消,候选保持待确认' };
}

/** 依据预检:空依据返回业务话拒绝文本,否则返回 null。 */
export function checkEvidence(evidence) {
  if (!Array.isArray(evidence) || evidence.length === 0) {
    return { status: 'rejected', note: '缺少数据依据,无法提交候选。请补充依据(如引用订单或客户)后重新提交。' };
  }
  return null;
}
