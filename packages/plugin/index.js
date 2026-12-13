import z from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { OntologyService } from './src/service.js'
import { handleQuery, handleListCandidates, handleGetCandidate, applyApproval, buildSnapshot, notifySubmitter, createNotifyCoalescer } from './src/tool-handlers.js'
import { formatQuery, formatCandidates, formatSubmit, formatDefinitions, formatAudit, formatDefinitionSubmit, formatDefinitionReview, formatScenarioLoad, formatEvidence, resolveEvidence, formatRoleSwitch, ROLE_LABELS, businessError, buildLabelMap } from './src/business-format.js'
import { validateDefinitionEntries } from './src/scenario-loader.js'
import { fileURLToPath } from 'node:url'

const scenarioDir = fileURLToPath(new URL('./scenario-b2b/', import.meta.url));
export const name = 'agent-platform-host'
export const inject = ['tools', 'approval', 'agents']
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
  const svc = new OntologyService({ dataDir: config.dataDir, roles: config.roles ?? [], initialRole: config.role ?? 'sales' });
  const disposeService = ctx.provide('ontology', svc);
  const role = () => svc.currentRole;
  let currentAgent = null;
  const offCreated = ctx.on('agent/created', (agent) => { currentAgent = agent; });

  // 审批后通知提交方会话:宿主侧 agents 注册表按会话 id 取 live agent,
  // agent.followup(msg) 投递下一条用户输入并立刻唤醒 agent(参考 dsh-schedule 的 send()。
  // 审批方会话 id 从 HTTP 路由侧拿不到(精确 fetch 路由只有 Request),同会话保护跳过。
  const agentsLookup = (sessionId) => { try { return ctx.agents?.get(sessionId); } catch { return undefined; } };
  const notifySubmitterAgent = (sessionId, text, approverSessionId) => notifySubmitter(agentsLookup, sessionId, text, approverSessionId);
  // 通知合并窗口:同一提交方会话 20 秒内的全部审批(候选与定义)合并为一条通知,
  // 避免「审批一次发一条」过碎;窗口到点只发送已入队的部分,新到达自动开新窗。
  const notifyCoalescer = createNotifyCoalescer((sessionId, text) => notifySubmitterAgent(sessionId, text), 20_000);

  const disposers = [
    ctx.tools.register(defineTool({
      name: 'ontology_query',
      description: '查询本体数据。结果已按你的角色做行级/列级过滤,与人类用户同一套权限。只读。',
      parameters: {
        object_type: { type: 'string', required: true, description: '对象类型名(如 kefu/order/baojia)。' },
        filter: { type: 'object', additionalProperties: true, description: '属性名到值的映射;值可为字符串、数字或 { in: [...] }。缺省查全部可见实例。' },
        instance_id: { type: 'string', description: '指定实例 ID 时只查该实例。' },
      },
      output: genericOutput((args, value) => formatQuery(args.object_type, value, buildLabelMap(svc.ontology))),
      execute: async (args) => { try { return handleQuery(args, svc, role()); } catch (e) { throw new Error(businessError(e)); } },
    })),
    ctx.tools.register(defineTool({
      name: 'ontology_submit_candidate',
      description: '以本体受控动作提交候选:提交即进入待处理队列,不等待批准、不立即执行,agent 提交后继续后续工作。你只能提议、不能执行;用户批准后由系统执行(经「审核候选」工具或工作台)。结果以业务语言呈现。',
      parameters: {
        action: { type: 'string', required: true, description: '已生效的本体动作名。' },
        params: { type: 'object', additionalProperties: true, required: true, description: '动作参数。' },
        evidence: { type: 'array', items: { type: 'object', additionalProperties: true }, required: true, description: '数据依据列表,每项 { ref, note? };ref 建议「对象类型:实例号」(如 customer:C-1),展示为业务名称;至少一项。' },
        reasoning: { type: 'string', required: true, description: '推理理由。' },
      },
      output: genericOutput((args, value) => formatSubmit(value, args.params)),
      execute: async (args, exec) => {
        try {
          const missing = checkEvidence(args.evidence);
          if (missing) return { candidate_id: '', outcome: 'rejected', status: 'rejected', note: missing.note };
          const id = await svc.propose({ action: args.action, params: args.params ?? {}, evidence: args.evidence ?? [], reasoning: args.reasoning ?? '', submitterSession: exec?.agent?.id });
          const actionDef0 = svc.ontology?.actions?.find(a => a.name === args.action);
          const allowedRoles = [...new Set([...(svc.opts?.roles ?? []).filter(r => (r.actionGrants ?? []).includes(args.action)).map(r => r.name), ...(actionDef0?.approvalRoles ?? [])])].map(n => ROLE_LABELS[n] ?? n);
          const roleHint = allowedRoles.length > 0 ? `需${allowedRoles.join('/')}批准` : actionDef0?.level === 'external-effect' ? '需财务批准(按分级)' : '当前身份可批(按分级)';
          return { candidate_id: id, status: 'pending', action: args.action, note: `候选已提交,进入待处理队列(编号 ${id})。${roleHint};审批非即时,批准后系统执行。用户批准时用「审核候选」工具处理。` };
        } catch (e) { throw new Error(businessError(e)); }
      },
    })),
    ctx.inject(['connection'], (scope) => {
      scope.effect(() => scope.connection.fetch.register({
        path: '/api/agent-platform/ontology-snapshot', methods: ['GET'], requestBody: 'buffered',
        fetch: async () => Response.json(await buildSnapshot(svc), { headers: { 'Cache-Control': 'no-store' } }),
      }), 'agent-platform: ontology snapshot route');
      scope.effect(() => scope.connection.fetch.register({
        path: '/api/agent-platform/switch-role', methods: ['POST'], requestBody: 'buffered',
        fetch: async (request) => { const body = await request.json(); try { svc.switchRole(body.role); return Response.json({ ok: true, current_role: svc.currentRole }); } catch (e) { return Response.json({ ok: false, error: businessError(e) }); } },
      }), 'agent-platform: switch role route');
      scope.effect(() => scope.connection.fetch.register({
        path: '/api/agent-platform/switch-mode', methods: ['POST'], requestBody: 'buffered',
        fetch: async (request) => { const body = await request.json(); try { svc.switchMode(body.mode); return Response.json({ ok: true, mode: svc.mode }); } catch (e) { return Response.json({ ok: false, error: businessError(e) }); } },
      }), 'agent-platform: switch mode route');
      scope.effect(() => scope.connection.fetch.register({
        path: '/api/agent-platform/review-candidate', methods: ['POST'], requestBody: 'buffered',
        fetch: async (request) => {
          const body = await request.json();
          try {
            if (body.decision === 'approve') {
              await svc.approve(body.candidate_id, svc.currentRole);
              const executed = await svc.executeCandidate(body.candidate_id);
              const c = (await svc.listCandidates()).find(x => x.id === body.candidate_id);
              const resultText = executed.status === 'succeeded'
                ? `已被批准并执行:${JSON.stringify(executed.changes ?? [])}`
                : `已被批准,但执行失败:${executed.error ?? '未知错误'}`;
              notifyCoalescer.queue(c?.submitterSession, `你在本体工作台提交的候选 ${body.candidate_id} ${resultText}`);
              return Response.json({ ok: true, status: executed.status, changes: executed.changes });
            }
            const reason = body.reason ?? '工作台驳回';
            await svc.reject(body.candidate_id, svc.currentRole, reason);
            const c = (await svc.listCandidates()).find(x => x.id === body.candidate_id);
            notifyCoalescer.queue(c?.submitterSession, `你在本体工作台提交的候选 ${body.candidate_id} 已被驳回:${reason}`);
            return Response.json({ ok: true, status: 'rejected' });
          } catch (e) { return Response.json({ ok: false, error: businessError(e) }); }
        },
      }), 'agent-platform: review candidate route');
      scope.effect(() => scope.connection.fetch.register({
        path: '/api/agent-platform/review-definitions', methods: ['POST'], requestBody: 'buffered',
        fetch: async (request) => {
          const body = await request.json();
          try {
            const decisions = (body.decisions ?? []).map((d) => ({ id: d.id, decision: d.decision, reason: d.reason }));
            const r = await svc.reviewDefinitions(decisions, svc.currentRole);
            // 全部通过才生效:此时按提交方会话合并通知(同一会话只发一条汇总),
            // 部分失败时整体不生效,不通知。
            if (r.errors.length === 0) {
              const bySession = new Map();
              for (const d of decisions) {
                const entry = r.reviewed?.find(e => e.id === d.id);
                const sid = entry?.submitterSession;
                if (!sid || typeof sid !== 'string') continue;
                const bucket = bySession.get(sid) ?? { accepted: [], rejected: [] };
                if (d.decision === 'accept') bucket.accepted.push(d.id);
                else bucket.rejected.push({ id: d.id, reason: d.reason ?? '' });
                bySession.set(sid, bucket);
              }
              for (const [sid, bucket] of bySession) {
                const parts = [];
                if (bucket.accepted.length > 0) parts.push(`${bucket.accepted.length} 条定义候选已批准生效`);
                if (bucket.rejected.length > 0) parts.push(`${bucket.rejected.length} 条被驳回:${bucket.rejected.map(x => `${x.id}(${x.reason})`).join('、')}`);
                notifyCoalescer.queue(sid, `你在本体工作台提交的 ${parts.join(';')}`);
              }
            }
            return Response.json({ ok: true, errors: r.errors, applied: r.changes.length });
          } catch (e) { return Response.json({ ok: false, error: businessError(e) }); }
        },
      }), 'agent-platform: review definitions route');
      scope.effect(() => scope.connection.fetch.register({
        path: '/api/agent-platform/reset-data', methods: ['POST'], requestBody: 'buffered',
        fetch: async () => { try { if (svc.mode !== 'admin') return Response.json({ ok: false, error: '请先在本体工作台切换到本体管理模式' }); await svc.resetAll(); return Response.json({ ok: true }); } catch (e) { return Response.json({ ok: false, error: businessError(e) }); } },
      }), 'agent-platform: reset data route');
      scope.effect(() => scope.connection.fetch.register({
        path: '/api/agent-platform/load-preset', methods: ['POST'], requestBody: 'buffered',
        fetch: async () => { try { if (svc.mode !== 'admin') return Response.json({ ok: false, error: '请先在本体工作台切换到本体管理模式' }); const r = await svc.loadScenario(scenarioDir); return Response.json({ ok: r.outcome === 'loaded', errors: r.errors }); } catch (e) { return Response.json({ ok: false, error: businessError(e) }); } },
      }), 'agent-platform: load preset route');
    }),
    ctx.tools.register(defineTool({
      name: 'ontology_list_candidates',
      description: '列出候选操作及其状态(只读,业务化表述)。审核决定权只属于用户,不提供给你。',
      parameters: {},
      output: genericOutput((args, value) => formatCandidates(value)),
      execute: async (args) => { try { return handleListCandidates(args, svc); } catch (e) { throw new Error(businessError(e)); } },
    })),
    ctx.tools.register(defineTool({
      name: 'ontology_propose_definition',
      description: '批量提交本体定义候选(仅本体管理模式可用)。条目字段规范必须严格遵守,平台只识别以下字段,多余字段会被拒绝:【对象】object 条目 content = { name, displayName?, visibleRoles?, properties: [...] },properties 每项只允许 { name, type, required, refType?, sourceColumn?, displayName?, allowedValues? },type 只允许 text|number|money|date|reference;值域用 allowedValues(字符串数组),不要用 enum;可见性用 visibleRoles(角色名数组);来源列映射用 sourceColumn(源表原始列名)。【属性】property 条目 content = { object, property: { name, type, required, refType?, sourceColumn?, displayName?, allowedValues? } }。【关系】link 条目 content = { name, from, to, cardinality },cardinality 只允许 1:1|1:N|N:M。【动作】action 条目 content = { name, objectType, params: [], checks: [], level, functions: [], affected?, preconditions?, approvalRoles? },level 只允许 read|internal-write|external-effect;approvalRoles 是建议可批准角色名数组;checks 每条必须是 { kind: "equals", left: {...}, right: {...} } 或 { kind: "in-range", field: {...}, min?, max? },引用写法 { source: "param", paramName } 或 { source: "instance", id, prop } 或 { source: "instance", idParam, prop };functions 可用:字符串 "create-instance"(创建动作所属对象,编号自动生成,候选参数并入实例);"update-instance"(更新动作所属对象);或对象条目 { fn: "update-instance", objectType?, idParam, props? } 更新指定对象(idParam 为取编号的候选参数名,props 值为标量或 { param: "候选参数名" } 引用候选参数);状态闸门用 { fn: "state-transition", idParam, field?, from: [允许的当前状态], to } (引擎执行前校验当前状态在 from 内);引擎计算用 { fn: "calculate", field, op: "multiply"|"add", a: { param }|{ value }, b: { param }|{ value } }(引擎计算并覆盖候选参数);填默认值用 { fn: "fill-default", param, value };条件分支 { fn: "condition-branch" } 暂不实现不要使用。affected 声明跨对象影响 [{ objectType, idParam }];preconditions 声明前置条件 [{ objectType, idParam, field, in: [允许值] }]。每条必附 evidence。提交后进入待批队列,由用户在本体工作台批准或驳回后生效;聊天界面不审批定义。',
      parameters: {
        entries: { type: 'array', items: { type: 'object', additionalProperties: true }, required: true, description: '候选条目数组,每项 { id, kind, content, evidence }。' },
      },
      output: genericOutput((args, value) => formatDefinitionSubmit(value)),
      execute: async (args, exec) => {
        try {
          const entries = args.entries ?? [];
          const entryErrors = validateDefinitionEntries(entries);
          if (entryErrors.length > 0) throw new Error(entryErrors.join(';'));
          const ids = await svc.proposeDefinitions(entries, exec?.agent?.id);
          const summary = entries.map(e => e.kind === 'object' ? `对象「${e.content?.name}」` : e.kind === 'action' ? `动作「${e.content?.name}」` : e.kind === 'link' ? `关系「${e.content?.from}→${e.content?.to}」` : `属性条目 ${e.id}`).join(';');
          return { proposed_ids: ids, outcome: 'pending', note: `已提交 ${ids.length} 条本体定义候选(${summary}),进入待批队列。批准与驳回请用户在本体工作台的待批定义中处理;聊天界面不审批定义。` };
        } catch (e) { throw new Error(businessError(e)); }
      },
    })),
    ctx.tools.register(defineTool({
      name: 'ontology_review_candidate',
      description: '审核操作候选只允许用户在本体工作台页面进行;本工具仅供工作台接口使用,agent 不得调用:调用即返回拒绝提示。',
      parameters: { candidate_id: { type: 'string', required: true, description: '待批候选编号。' } },
      output: genericOutput((args, value) => value?.text),
      execute: async () => { return { text: '审核只能在「本体工作台」页面进行:请在左侧打开本体工作台,在审核队列中批准或驳回。聊天界面不提供审批。' }; },
    })),
    ctx.tools.register(defineTool({
      name: 'ontology_review_definitions',
      description: '审核待批本体定义候选只允许用户在本体工作台页面进行;本工具仅供工作台接口使用,agent 不得调用:调用即返回拒绝提示。',
      parameters: {
        decisions: { type: 'array', items: { type: 'object', additionalProperties: true }, required: true, description: '决定数组(仅供工作台接口使用)。' },
      },
      output: genericOutput((args, value) => value?.text),
      execute: async () => { return { text: '本体定义审核只能在「本体工作台」页面进行:请在左侧打开本体工作台,在待批定义中批准或驳回。聊天界面不审批定义。' }; },
    })),
    ctx.tools.register(defineTool({
      name: 'ontology_read_definition',
      description: '读取当前已生效的本体定义与待批定义候选(只读,业务化表述)。用于核对对象/属性/动作是否已生效。',
      parameters: {},
      output: genericOutput((args, value) => formatDefinitions(value)),
      execute: async () => { try { return { ontology: await svc.loadOntology(), pending_definitions: await svc.listDefinitionProposals() }; } catch (e) { throw new Error(businessError(e)); } },
    })),
    ctx.tools.register(defineTool({
      name: 'ontology_switch_mode',
      description: '切换会话模式:business=业务使用(只能用已生效动作提交候选,禁止改本体);admin=本体管理(可提交/修改本体定义候选)。默认 business。',
      parameters: { mode: { type: 'string', required: true, description: 'business 或 admin。' } },
      output: genericOutput((args, value) => value?.text),
      execute: async (args) => { try { svc.switchMode(args.mode); return { text: `当前模式已切换为:${args.mode === 'admin' ? '本体管理(可提交与修改本体定义)' : '业务使用(仅使用已生效动作,不修改本体)'}。` }; } catch (e) { throw new Error(businessError(e)); } },
    })),
    ctx.tools.register(defineTool({
      name: 'ontology_query_audit',
      description: '查询审计记录(只读,业务化表述):提案、决策、执行三层,可过滤对象类型与操作人。',
      parameters: {
        object_type: { type: 'string', description: '对象类型名,可选。' },
        object_id: { type: 'string', description: '对象实例编号,可选;可按受影响对象查完整历史。' },
        actor: { type: 'string', description: '操作人,可选。' },
        from: { type: 'string', description: '起始时间(ISO),可选。' },
        to: { type: 'string', description: '结束时间(ISO),可选。' },
      },
      output: genericOutput((args, value) => formatAudit(value?.records ?? [])),
      execute: async (args) => { try { return { records: await svc.auditQuery({ objectType: args.object_type, objectId: args.object_id, actor: args.actor, from: args.from, to: args.to }) }; } catch (e) { throw new Error(businessError(e)); } },
    })),
    ctx.tools.register(defineTool({
      name: 'ontology_switch_role',
      description: '切换当前会话的审批身份:sales=业务员、manager=主管、finance=财务。切换只影响权限判定,不影响数据;候选的批准以当前身份校验。',
      parameters: {
        role: { type: 'string', required: true, description: '三档:sales(业务员)、manager(主管)、finance(财务)。' },
      },
      output: genericOutput((args, value) => formatRoleSwitch(value)),
      execute: async (args) => { try { svc.switchRole(args.role); return { role: svc.currentRole }; } catch (e) { throw new Error(businessError(e)); } },
    })),
    ctx.tools.register(defineTool({
      name: 'ontology_load_scenario',
      description: '演示场景管理。mode=preview:预览 demo-data 数据源表结构与样本(只读);mode=import:清空后导入 demo-data 全部 17 张表(需本体已生效,批准一次);mode=load:回退路径,载入预置本体定义候选+基础数据;mode=reset:仅清空平台数据。',
      parameters: {
        mode: { type: 'string', description: '可选:省略或 load=载入场景包;reset=仅清空数据。' },
      },
      output: genericOutput((args, value) => formatScenarioLoad(value)),
      execute: async (args, exec) => {
        try {
          const mode = args.mode ?? 'load';
          if (mode !== 'preview' && svc.mode !== 'admin') return { mode, outcome: 'business-mode', errors: [], ids: [], imports: [], errorText: '当前是业务模式:载入/清空/重置演示场景属于本体管理操作,请用户在本体工作台页面切换到本体管理模式后再操作(对话中不切换)。预览不受限制。' };
          if (mode === 'reset') {
            const agentR = exec.agent ?? currentAgent;
            if (agentR) {
              const outcomeR = await ctx.approval.request({ agent: agentR, toolName: 'ontology_load_scenario', reason: '将清空平台全部业务数据(不可撤销,本体定义保留)。请确认。' });
              if (outcomeR !== 'allowed-once') return { mode: 'reset', reset_done: false, imports: [], errors: [], ids: [], outcome: outcomeR };
            }
            await svc.resetAll(); return { mode: 'reset', reset_done: true, imports: [], errors: [], ids: [], outcome: 'allowed-once' };
          }
          if (mode === 'preview') { const pv = await svc.previewScenario(scenarioDir + '/demo-data'); return { mode: 'preview', tables: pv.tables, domainNote: pv.domainNote }; }
          if (mode === 'import') {
            const agent0 = exec.agent ?? currentAgent;
            if (!agent0) return { mode: 'import', imports: [], errors: [], ids: [], outcome: 'unavailable' };
            const outcome0 = await ctx.approval.request({ agent: agent0, toolName: 'ontology_load_scenario', reason: '将导入 demo-data 全部 17 张表数据(会先清空平台数据)。请批准或拒绝。' });
            if (outcome0 !== 'allowed-once') return { mode: 'import', imports: [], errors: [], ids: [], outcome: outcome0 };
            await svc.resetData();
            const r0 = await svc.importScenario(scenarioDir + '/demo-data');
            if (r0.outcome === 'failed') { return { mode: 'import', imports: r0.imports, errors: r0.errors, ids: [], outcome: 'failed', cleared: true }; }
            return { mode: 'import', imports: r0.imports, errors: [], ids: [], outcome: 'allowed-once', cleared: true };
          }
          const r = await svc.loadScenario(scenarioDir);
          if (r.outcome === 'failed') return { mode: 'load', imports: r.imports, errors: r.errors, ids: [], outcome: 'failed', cleared: r.cleared };
          return { mode: 'load', imports: r.imports, errors: [], ids: [], outcome: 'allowed-once', cleared: r.cleared, note: '预置场景为出厂恢复,本体定义已直接生效,演示数据已导入;无需批准。' };
        } catch (e) { throw new Error(businessError(e)); }
      },
    })),
  ];
  return () => { offCreated(); disposeService(); notifyCoalescer.dispose(); for (const d of disposers) d(); };
}
