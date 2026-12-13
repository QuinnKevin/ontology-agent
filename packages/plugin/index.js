import z from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { OntologyService } from './src/service.js'
import { handleQuery, handleListCandidates, applyApproval } from './src/tool-handlers.js'
import { formatQuery, formatCandidates, formatSubmit, formatDefinitions, formatAudit, formatDefinitionSubmit, businessError } from './src/business-format.js'

export const name = 'agent-platform-host'
export const inject = ['tools', 'approval']
export const Config = z.object({
  dataDir: z.string().default('agent-platform-data'),
  roles: z.any().default([]),
  role: z.string().default('sales'),
})

const checkEvidence = (evidence) => {
  if (!Array.isArray(evidence) || evidence.length === 0) return { status: 'rejected', note: '缺少数据依据,无法提交候选。请补充依据(如引用订单或客户)后重新提交。' };
  return null;
};

const genericOutput = (render) => ({ schema: { type: 'object', additionalProperties: true }, render: (args, value) => [{ type: 'text', text: render(args, value) }] });

export function apply(ctx, config) {
  const svc = new OntologyService({ dataDir: config.dataDir, roles: config.roles ?? [] });
  const disposeService = ctx.provide('ontology', svc);
  const role = config?.role ?? 'sales';
  let currentAgent = null;
  const offCreated = ctx.on('agent/created', (agent) => { currentAgent = agent; });

  const disposers = [
    ctx.tools.register(defineTool({
      name: 'ontology_query',
      description: '查询本体数据。结果已按你的角色做行级/列级过滤,与人类用户同一套权限。只读。',
      parameters: {
        object_type: { type: 'string', required: true, description: '对象类型名(如 kefu/order/baojia)。' },
        filter: { type: 'object', additionalProperties: true, description: '属性名到值的映射;值可为字符串、数字或 { in: [...] }。缺省查全部可见实例。' },
        instance_id: { type: 'string', description: '指定实例 ID 时只查该实例。' },
      },
      output: genericOutput((args, value) => formatQuery(args.object_type, value)),
      execute: async (args) => { try { return handleQuery(args, svc, role); } catch (e) { throw new Error(businessError(e)); } },
    })),
    ctx.tools.register(defineTool({
      name: 'ontology_submit_candidate',
      description: '以本体受控动作提交候选,随后系统向用户发起批准/拒绝询问。你只能提议、不能执行;只有用户批准后系统才执行。结果以业务语言呈现。',
      parameters: {
        action: { type: 'string', required: true, description: '已生效的本体动作名。' },
        params: { type: 'object', additionalProperties: true, required: true, description: '动作参数。' },
        evidence: { type: 'array', items: { type: 'object', additionalProperties: true }, required: true, description: '数据依据列表,每项 { ref, note? };至少一项。' },
        reasoning: { type: 'string', required: true, description: '推理理由。' },
      },
      output: genericOutput((args, value) => formatSubmit(value, args.params)),
      execute: async (args, exec) => {
        try {
          const missing = checkEvidence(args.evidence);
          if (missing) return { candidate_id: '', outcome: 'rejected', status: 'rejected', note: missing.note };
          const id = await svc.propose({ action: args.action, params: args.params ?? {}, evidence: args.evidence ?? [], reasoning: args.reasoning ?? '' });
          const agent = exec.agent ?? currentAgent;
          if (!agent) return { candidate_id: id, outcome: 'unavailable', status: 'pending' };
          const outcome = await ctx.approval.request({ agent, toolName: 'ontology_submit_candidate', reason: `候选:动作「${args.action}」,理由:${args.reasoning ?? ''},依据 ${(args.evidence ?? []).length} 条。请批准或拒绝。` });
          const approved = await applyApproval(svc, id, role, outcome);
          if (approved.status === 'approved') { const executed = await svc.executeCandidate(id); return { ...approved, execution: executed.status, changes: executed.changes }; }
          return approved;
        } catch (e) { throw new Error(businessError(e)); }
      },
    })),
    ctx.tools.register(defineTool({
      name: 'ontology_list_candidates',
      description: '列出候选操作及其状态(只读,业务化表述)。审核决定权只属于用户,不提供给你。',
      parameters: {},
      output: genericOutput((args, value) => formatCandidates(value)),
      execute: async (args) => { try { return handleListCandidates(args, svc); } catch (e) { throw new Error(businessError(e)); } },
    })),
    ctx.tools.register(defineTool({
      name: 'ontology_propose_definition',
      description: '批量提交本体定义候选。条目字段规范(必须严格遵守,否则校验失败): object 条目 content = { name, properties: [{ name, type, required, refType? }] },type 只允许 text|number|money|date|reference; property 条目 content = { object, property: { name, type, required, refType? } }; link 条目 content = { name, from, to, cardinality },cardinality 只允许 1:1|1:N|N:M; action 条目 content = { name, objectType, params: [], checks: [], level, functions: [] },level 只允许 read|internal-write|external-effect,functions 可用值 create-instance。每条必附 evidence。提交后系统向用户发起批准/拒绝询问;确认后生效。',
      parameters: {
        entries: { type: 'array', items: { type: 'object', additionalProperties: true }, required: true, description: '候选条目数组,每项 { id, kind, content, evidence }。' },
      },
      output: genericOutput((args, value) => formatDefinitionSubmit(value)),
      execute: async (args, exec) => {
        try {
          const entries = args.entries ?? [];
          for (const e of entries) {
            const c = e.content ?? {};
            if (e.kind === 'action') {
              if (typeof c.name !== 'string' || typeof c.objectType !== 'string' || !Array.isArray(c.params) || !Array.isArray(c.checks) || !['read', 'internal-write', 'external-effect'].includes(c.level) || !Array.isArray(c.functions)) throw new Error(`action 条目 ${e.id} 字段错误: 必须为 { name, objectType, params: [], checks: [], level, functions: [] }; 收到 ${JSON.stringify(c)}`);
            } else if (e.kind === 'object') {
              if (typeof c.name !== 'string' || !Array.isArray(c.properties)) throw new Error(`object 条目 ${e.id} 字段错误: 必须为 { name, properties: [{ name, type, required }] }; 收到 ${JSON.stringify(c)}`);
            } else if (e.kind === 'link') {
              if (typeof c.name !== 'string' || typeof c.from !== 'string' || typeof c.to !== 'string' || !['1:1', '1:N', 'N:M'].includes(c.cardinality)) throw new Error(`link 条目 ${e.id} 字段错误: 必须为 { name, from, to, cardinality }; 收到 ${JSON.stringify(c)}`);
            } else if (e.kind === 'property') {
              if (typeof c.object !== 'string' || typeof c.property?.name !== 'string') throw new Error(`property 条目 ${e.id} 字段错误: 必须为 { object, property: { name, type, required } }; 收到 ${JSON.stringify(c)}`);
            }
          }
          const ids = await svc.proposeDefinitions(entries);
          const agent = exec.agent ?? currentAgent;
          if (!agent) return { proposed_ids: ids, outcome: 'unavailable' };
          const summary = entries.map(e => e.kind === 'object' ? `新增对象「${e.content?.name}」` : e.kind === 'action' ? `新增动作「${e.content?.name}」(等级:${e.content?.level})` : e.kind === 'link' ? `新增关系「${e.content?.from}→${e.content?.to}」` : `属性条目 ${e.id}`).join(';');
          const outcome = await ctx.approval.request({ agent, toolName: 'ontology_propose_definition', reason: `本体定义候选 ${ids.length} 条:${summary}。请批准或拒绝。` });
          if (outcome === 'allowed-once') { const r = await svc.reviewDefinitions((entries).map(e => ({ id: e.id, decision: 'accept' })), role); return { proposed_ids: ids, outcome, errors: r.errors }; }
          if (outcome === 'rejected') { const r = await svc.reviewDefinitions((entries).map(e => ({ id: e.id, decision: 'reject', reason: 'user rejected' })), role); return { proposed_ids: ids, outcome, errors: r.errors }; }
          return { proposed_ids: ids, outcome };
        } catch (e) { throw new Error(businessError(e)); }
      },
    })),
    ctx.tools.register(defineTool({
      name: 'ontology_read_definition',
      description: '读取当前已生效的本体定义与待批定义候选(只读,业务化表述)。用于核对对象/属性/动作是否已生效。',
      parameters: {},
      output: genericOutput((args, value) => formatDefinitions(value)),
      execute: async () => { try { return { ontology: await svc.loadOntology(), pending_definitions: await svc.listDefinitionProposals() }; } catch (e) { throw new Error(businessError(e)); } },
    })),
    ctx.tools.register(defineTool({
      name: 'ontology_query_audit',
      description: '查询审计记录(只读,业务化表述):提案、决策、执行三层,可过滤对象类型与操作人。',
      parameters: {
        object_type: { type: 'string', description: '对象类型名,可选。' },
        actor: { type: 'string', description: '操作人,可选。' },
        from: { type: 'string', description: '起始时间(ISO),可选。' },
        to: { type: 'string', description: '结束时间(ISO),可选。' },
      },
      output: genericOutput((args, value) => formatAudit(value?.records ?? [])),
      execute: async (args) => { try { return { records: await svc.auditQuery({ objectType: args.object_type, actor: args.actor, from: args.from, to: args.to }) }; } catch (e) { throw new Error(businessError(e)); } },
    })),
  ];
  return () => { offCreated(); disposeService(); for (const d of disposers) d(); };
}
