import { defineTool } from '@deepseek-ai/dsh-tools'
import z from '@deepseek-ai/schemastery'
import { TOOL_NAMES, handleQuery, handleSubmitCandidate, handleListCandidates, handleProposeDefinition } from './tool-handlers.js'

export const name = 'agent-platform-tools'
export const inject = ['tools', 'ontology']
export const Config = z.object({ role: z.string().default('sales') })

const DEFS = [
  {
    name: 'ontology_query',
    description: '查询本体数据。结果已按当前角色做行级/列级过滤,与人类用户同一套权限。只读。',
    parameters: {
      object_type: { type: 'string', required: true, description: '对象类型名(如 kefu/order/baojia)。' },
      filter: { type: 'object', description: '属性名到值的映射;值可为字符串、数字或 { in: [...] }。缺省查全部可见实例。' },
      instance_id: { type: 'string', description: '指定实例 ID 时只查该实例。' },
    },
    execute: (args, ctx, role) => handleQuery(args, ctx.get('ontology'), role),
  },
  {
    name: 'ontology_submit_candidate',
    description: '以本体受控动作提交一个候选操作。你只能提交候选、不能执行;执行由用户在审核界面批准后由系统完成。校验失败会返回差异清单。',
    parameters: {
      action: { type: 'string', required: true, description: '已生效的本体动作名。' },
      params: { type: 'object', required: true, description: '动作参数。' },
      evidence: { type: 'array', required: true, description: '数据依据列表,每项 { ref: 引用对象, note?: 说明 };至少一项,否则不可被批准。' },
      reasoning: { type: 'string', required: true, description: '推理理由,随候选展示给审核人。' },
    },
    execute: (args, ctx, role) => handleSubmitCandidate(args, ctx.get('ontology')),
  },
  {
    name: 'ontology_list_candidates',
    description: '列出候选操作及其状态(只读)。审核决定权只属于用户在审核界面,不提供给你。',
    parameters: {},
    execute: (args, ctx, role) => handleListCandidates(args, ctx.get('ontology')),
  },
  {
    name: 'ontology_propose_definition',
    description: '批量提交本体定义候选(对象/属性/关系/动作)。每条必须附数据依据(evidence),否则被拒。确认/打回/修改由本体管理员在管理界面完成,本工具只负责提议。',
    parameters: {
      entries: { type: 'array', required: true, description: '候选条目数组,每项 { id, kind: object|property|link|action, content, evidence }。' },
    },
    execute: (args, ctx, role) => handleProposeDefinition(args, ctx.get('ontology')),
  },
];

export function apply(ctx, config) {
  const role = config?.role ?? 'sales';
  const disposers = DEFS.map(def => ctx.tools.register(defineTool({
    name: def.name, description: def.description, parameters: def.parameters,
    execute: (args, exec) => def.execute(args, ctx, role),
  })));
  return () => { for (const d of disposers) d(); };
}
