import { defineTool } from '@deepseek-ai/dsh-tools'
import z from '@deepseek-ai/schemastery'
import { TOOL_NAMES, handleQuery, handleListCandidates, applyApproval } from './tool-handlers.js'

export const name = 'agent-platform-tools'
export const inject = ['tools', 'ontology', 'approval']
export const Config = z.object({ role: z.string().default('sales') })

export function apply(ctx, config) {
  const role = config?.role ?? 'sales';
  const svc = ctx.get('ontology');
  let currentAgent = null;
  ctx.on('agent/created', (agent) => { currentAgent = agent; });

  const askApprove = async (candidateId, action, params, reasoning, evidence) => {
    if (!currentAgent) return { outcome: 'unavailable', status: 'pending', candidate_id: candidateId };
    const outcome = await ctx.approval.ask({
      agent: currentAgent,
      toolName: 'ontology_submit_candidate',
      reason: `候选 ${candidateId}: 动作 ${action},参数 ${JSON.stringify(params)},理由 ${reasoning},依据 ${evidence.length} 条。请批准或拒绝。`,
    });
    return applyApproval(svc, candidateId, role, outcome);
  };

  const defs = [
    {
      name: 'ontology_query',
      description: '查询本体数据。结果已按当前角色做行级/列级过滤,与人类用户同一套权限。只读。',
      parameters: {
        object_type: { type: 'string', required: true, description: '对象类型名(如 kefu/order/baojia)。' },
        filter: { type: 'object', description: '属性名到值的映射;值可为字符串、数字或 { in: [...] }。缺省查全部可见实例。' },
        instance_id: { type: 'string', description: '指定实例 ID 时只查该实例。' },
      },
      execute: (args) => handleQuery(args, svc, role),
    },
    {
      name: 'ontology_submit_candidate',
      description: '以本体受控动作提交一个候选操作,随后系统向用户发起批准/拒绝询问。你只能提议、不能执行;只有用户批准后系统才执行。校验失败会返回差异清单。',
      parameters: {
        action: { type: 'string', required: true, description: '已生效的本体动作名。' },
        params: { type: 'object', required: true, description: '动作参数。' },
        evidence: { type: 'array', required: true, description: '数据依据列表,每项 { ref: 引用对象, note?: 说明 };至少一项,否则不可被批准。' },
        reasoning: { type: 'string', required: true, description: '推理理由,随候选展示给审核人。' },
      },
      execute: async (args) => {
        const id = await svc.propose({ action: args.action, params: args.params ?? {}, evidence: args.evidence ?? [], reasoning: args.reasoning ?? '' });
        return askApprove(id, args.action, args.params ?? {}, args.reasoning ?? '', args.evidence ?? []);
      },
    },
    {
      name: 'ontology_list_candidates',
      description: '列出候选操作及其状态(只读)。审核决定权只属于用户在审核界面,不提供给你。',
      parameters: {},
      execute: (args) => handleListCandidates(args, svc),
    },
    {
      name: 'ontology_propose_definition',
      description: '批量提交本体定义候选(对象/属性/关系/动作)。每条必须附数据依据(evidence),否则被拒。随后系统向用户发起批准/拒绝询问;确认后生效。逐条手动修改暂不支持。',
      parameters: {
        entries: { type: 'array', required: true, description: '候选条目数组,每项 { id, kind: object|property|link|action, content, evidence }。' },
      },
      execute: async (args) => {
        const ids = await svc.proposeDefinitions(args.entries ?? []);
        if (!currentAgent) return { proposed_ids: ids, outcome: 'unavailable' };
        const outcome = await ctx.approval.ask({
          agent: currentAgent,
          toolName: 'ontology_propose_definition',
          reason: `本体定义候选 ${ids.length} 条: ${JSON.stringify((args.entries ?? []).map(e => ({ id: e.id, kind: e.kind, evidence: e.evidence ?? '(无)' })))}。请批准或拒绝。`,
        });
        if (outcome === 'allowed-once') {
          const result = await svc.reviewDefinitions((args.entries ?? []).map(e => ({ id: e.id, decision: 'accept' })), role);
          return { proposed_ids: ids, outcome, errors: result.errors };
        }
        if (outcome === 'rejected') {
          const result = await svc.reviewDefinitions((args.entries ?? []).map(e => ({ id: e.id, decision: 'reject', reason: 'user rejected' })), role);
          return { proposed_ids: ids, outcome, errors: result.errors };
        }
        return { proposed_ids: ids, outcome, note: '无人应答,候选保持待确认' };
      },
    },
  ];
  const disposers = defs.map(def => ctx.tools.register(defineTool({
    name: def.name, description: def.description, parameters: def.parameters, execute: def.execute,
  })));
  return () => { for (const d of disposers) d(); };
}
