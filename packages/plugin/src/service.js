import { openStorage, createQueryEngine, createPermissions, createCandidateQueue, createAuditLog, runChecks, runGuards, importCsv, reviewProposal, validateFieldReferences, nextDocId as coreNextDocId, applyCalcAndDefaults } from '@agent-platform/core';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { loadScenarioFiles, preflightScenario, previewSource, importSource, DEMO_SPEC, validateDefinitionEntries, buildDefinitionFromEntries, readDomainGuide, matchObject, parseHeader } from './scenario-loader.js';

/** 对象类型 → 单据编号前缀(演示口径)。未列出的对象用 R 前缀。 */
const ID_PREFIXES = { customer: 'C', contact: 'CT', product: 'P', inquiry: 'X', quotation: 'Q', 'quotation-line': 'QL', order: 'SO', 'order-line': 'OL', supplier: 'S', 'purchase-order': 'PO', shipment: 'SH', 'packing-list': 'PL', invoice: 'INV', payment: 'PY', reconciliation: 'RC', expense: 'EX', document: 'DOC' };
const affectedOf = (def, params) => (def?.affected ?? []).map(a => ({ objectType: a.objectType, id: String(params?.[a.idParam] ?? '') })).filter(a => a.id);

/** @typedef {import('@agent-platform/core').RoleDef} RoleDef */
/** @typedef {import('@agent-platform/core').Filter} Filter */
/** @typedef {import('@agent-platform/core').OntologyDef} OntologyDef */
/** @typedef {import('@agent-platform/core').ProposalEntry} ProposalEntry */
/** @typedef {import('@agent-platform/core').ReviewDecision} ReviewDecision */

export class OntologyService {
  constructor(opts) {
    this.opts = opts;
    this.dataDir = opts.dataDir;
    this.ontology = null;
    this.definitionProposals = [];
    this.currentRole = opts.initialRole ?? 'sales';
    this.mode = 'business';
    this.readyP = this.init();
  }
  switchRole(role) {
    const known = (this.opts.roles ?? []).some(r => r.name === role);
    if (!known) throw new Error(`角色不存在: ${role}`);
    this.currentRole = role;
  }
  switchMode(mode) {
    if (mode !== 'business' && mode !== 'admin') throw new Error('模式只能是 business(业务)或 admin(本体管理)');
    this.mode = mode;
  }
  async init() {
    this.storage = await openStorage(this.dataDir);
    this.ontology = await this.storage.loadOntology();
    this.engine = createQueryEngine(this.storage);
    this.refreshPermissions();
    this.audit = await createAuditLog(this.storage);
    this.queue = createCandidateQueue(this.storage, this.queueOpts());
    this.definitionFile = this.dataDir + '/definition-proposals.json';
    try { this.definitionProposals = JSON.parse(await readFile(this.definitionFile, 'utf8')); } catch { this.definitionProposals = []; }
  }
  valueDomainDifferences(def, params) {
    const obj = this.ontology?.objects.find(o => o.name === def.objectType);
    const diffs = [];
    for (const p of obj?.properties ?? []) {
      if (!p.allowedValues?.length) continue;
      const v = params[p.name];
      if (v === undefined || v === null || v === '') continue;
      if (!p.allowedValues.includes(String(v))) diffs.push({ rule: 'value-domain', expected: `允许值:${p.allowedValues.join('/')}`, actual: String(v) });
    }
    return diffs;
  }
  refreshPermissions() {
    const onto = this.ontology;
    const roles = (this.opts.roles ?? []).map(r => {
      const actionGrants = [...(r.actionGrants ?? [])];
      for (const a of onto?.actions ?? []) if (a.approvalRoles?.includes(r.name)) actionGrants.push(a.name);
      const objectGrants = { ...(r.objectGrants ?? {}) };
      for (const o of onto?.objects ?? []) {
        if (o.visibleRoles?.length) { if (o.visibleRoles.includes(r.name)) objectGrants[o.name] = objectGrants[o.name] ?? {}; else delete objectGrants[o.name]; }
      }
      return { name: r.name, objectGrants, actionGrants };
    });
    this.perms = createPermissions(roles);
  }
  canApproveWithFallback(actor, action) {
    const roles = this.opts.roles ?? [];
    const anyGranted = roles.some(r => (r.actionGrants ?? []).includes(action)) || (this.ontology?.actions.find(a => a.name === action)?.approvalRoles?.length ?? 0) > 0;
    if (anyGranted) return this.perms.canApprove(actor, action);
    const def = this.ontology?.actions.find(a => a.name === action);
    if (!def) return false;
    if (def.level === 'external-effect') return actor === 'finance';
    return true;
  }
  queueOpts() {
    return {
      canApprove: (actor, action) => this.canApproveWithFallback(actor, action),
      canRevoke: (actor, action) => this.canApproveWithFallback(actor, action),
      validate: async (action, params) => {
        const def = this.ontology?.actions.find(a => a.name === action);
        if (!def) return { passed: true, differences: [] };
        const hasChecks = def.checks.length > 0 || (def.preconditions?.length ?? 0) > 0 || def.functions.some(f => typeof f === 'object' && f?.fn === 'state-transition') || (this.ontology?.objects.find(o => o.name === def.objectType)?.properties.some(p => p.allowedValues?.length) ?? false);
        if (!hasChecks) return { passed: true, differences: [] };
        const c = await runChecks(def.checks, params, this.engine);
        const g = await runGuards(def, params, this.engine);
        const d = this.valueDomainDifferences(def, params);
        return { passed: c.passed && g.passed && d.length === 0, differences: [...c.differences, ...g.differences, ...d] };
      },
    };
  }
  async ready() { await this.readyP; }
  async loadOntology() { await this.ready(); return this.storage.loadOntology(); }
  async saveOntology(def) { await this.ready(); await this.storage.saveOntology(def); this.ontology = def; this.refreshPermissions(); }
  async importCsv(csvText, mapping, targetType, def) { await this.ready(); return importCsv(csvText, mapping, this.storage, targetType, def ?? this.ontology ?? undefined); }
  async query(type, filter, role) {
    await this.ready();
    const merged = this.perms.effectiveFilter(role, type, filter);
    if (merged === null) return [];
    const rows = await this.engine.find(type, merged);
    const visible = this.perms.visibleProps(role, type);
    if (visible === null) return [];
    if (visible.length === 0) return rows;
    return rows.map(r => ({ id: r.id, props: Object.fromEntries(Object.entries(r.props).filter(([k]) => visible.includes(k))) }));
  }
  async get(type, id, role) { const rows = await this.query(type, {}, role); return rows.find(r => r.id === id) ?? null; }
  async listCandidates() { await this.ready(); return this.queue.list(); }
  async executeCandidate(id) {
    await this.ready();
    const c = (await this.queue.list()).find(x => x.id === id);
    if (!c) throw new Error(`candidate not found: ${id}`);
    const def = this.ontology?.actions.find(a => a.name === c.action);
    if (!def) throw new Error(`no such action: ${c.action}`);
    await this.queue.markExecuting(id);
    try {
      const changes = await this.runFunctions(def, c.params);
      await this.queue.succeed(id, changes, def.level === 'external-effect' ? `idem-${id}` : undefined);
      const approver = [...c.decisions].reverse().find(d => d.kind === 'approve')?.actor ?? this.currentRole ?? 'system';
      await this.audit.appendExecution({ objectType: def.objectType, objectId: id, actor: approver, at: new Date().toISOString(), detail: { action: c.action, changes, params: c.params, affected: affectedOf(def, c.params) } });
      return { id, status: 'succeeded', changes };
    } catch (e) {
      await this.queue.fail(id, String(e));
      return { id, status: 'failed', error: String(e) };
    }
  }
  async runFunctions(def, params) {
    const changes = [];
    params = applyCalcAndDefaults(def, params);
    const resolveProps = (props) => Object.fromEntries(Object.entries(props ?? {}).map(([k, v]) => [k, (v !== null && typeof v === 'object' && !Array.isArray(v) && 'param' in v) ? params[String(v.param)] : v]));
    const fns = (def.functions ?? []).map(f => typeof f === 'string' ? { fn: f } : { fn: f.fn, objectType: f.objectType, idParam: f.idParam, props: f.props, field: f.field, from: f.from, to: f.to });
    for (const f of fns) {
      if (f.fn === 'fill-default' || f.fn === 'calculate') continue;
      if (f.fn === 'create-instance') {
        const objectType = f.objectType ?? def.objectType;
        const id = params.id ?? await this.nextDocId(objectType);
        const props = { ...resolveProps(f.props), ...params }; delete props.id;
        await this.storage.appendInstance(objectType, id, props);
        changes.push({ fn: 'create-instance', objectType, id, props });
      } else if (f.fn === 'state-transition') {
        const objectType = f.objectType ?? def.objectType;
        const id = String(params[f.idParam ?? 'id'] ?? '');
        if (!id) throw new Error('state-transition 缺少目标编号');
        const field = f.field ?? 'status';
        await this.storage.updateInstance(objectType, id, { [field]: f.to });
        changes.push({ fn: 'state-transition', objectType, id, props: { [field]: f.to } });
      } else if (f.fn === 'update-instance') {
        const objectType = f.objectType ?? def.objectType;
        const id = String(params[f.idParam ?? 'id'] ?? '');
        if (!id) throw new Error(`update-instance 缺少目标编号(参数 ${f.idParam ?? 'id'})`);
        const props = f.props ? resolveProps(f.props) : Object.fromEntries(Object.entries(params).filter(([k]) => k !== 'id' && k !== (f.idParam ?? 'id')));
        await this.storage.updateInstance(objectType, id, props);
        changes.push({ fn: 'update-instance', objectType, id, props });
      } else {
        throw new Error(`unknown function: ${f.fn}`);
      }
    }
    return changes;
  }
  async nextDocId(objectType) {
    await this.ready();
    const prefix = ID_PREFIXES[objectType] ?? 'R';
    const ids = [];
    for await (const r of this.storage.scan(objectType)) ids.push(r.id);
    return coreNextDocId(prefix, ids);
  }
  async resetData() {
    await this.ready();
    await this.storage.reset();
    await rm(join(this.dataDir, 'audit.jsonl'), { force: true });
    await rm(join(this.dataDir, 'candidates.jsonl'), { force: true });
    this.queue = createCandidateQueue(this.storage, this.queueOpts());
    this.audit = await createAuditLog(this.storage);
  }
  async resetAll() {
    await this.ready();
    await this.storage.reset();
    await rm(join(this.dataDir, 'audit.jsonl'), { force: true });
    await rm(join(this.dataDir, 'candidates.jsonl'), { force: true });
    await rm(this.definitionFile, { force: true });
    this.queue = createCandidateQueue(this.storage, this.queueOpts());
    this.audit = await createAuditLog(this.storage);
    const empty = { objects: [], links: [], actions: [] };
    await this.storage.saveOntology(empty);
    this.ontology = empty;
    this.refreshPermissions();
    this.definitionProposals = [];
  }
  async loadScenario(scenarioDir) {
    await this.ready();
    let entries = [];
    try { entries = JSON.parse(await readFile(join(scenarioDir, 'ontology-candidates.json'), 'utf8')); } catch { return { outcome: 'failed', cleared: false, entries: [], imports: [], errors: [{ file: 'ontology-candidates.json', reason: '清单文件缺失或不可解析' }], ids: [] }; }
    const entryErrors = validateDefinitionEntries(entries);
    if (entryErrors.length > 0) return { outcome: 'failed', cleared: false, entries: [], imports: [], errors: entryErrors.map(reason => ({ file: 'ontology-candidates.json', reason })), ids: [] };
    await this.resetAll();
    const loaded = await this.importScenario(join(scenarioDir, 'demo-data'), DEMO_SPEC, buildDefinitionFromEntries(entries));
    const { imports, errors } = loaded;
    if (loaded.outcome === 'failed') { await this.resetAll(); return { outcome: 'failed', cleared: true, entries: [], imports, errors, ids: [] }; }
    await this.saveOntology(buildDefinitionFromEntries(entries));
    return { outcome: 'loaded', cleared: true, entries, imports, errors, ids: [] };
  }
  async previewScenario(sourceDir) { await this.ready(); const tables = await previewSource(sourceDir); const domainNote = await readDomainGuide(sourceDir); return { tables, domainNote }; }
  async importScenario(sourceDir, spec = DEMO_SPEC, defOverride) {
    await this.ready();
    const def = defOverride ?? this.ontology;
    const errors = [];
    for (const specEntry of spec) {
      let csv = '';
      try { csv = await readFile(join(sourceDir, 'data', specEntry.file), 'utf8'); } catch { errors.push({ file: specEntry.file, reason: '文件缺失' }); continue; }
      const obj = matchObject(def, parseHeader(csv), specEntry.idColumn, specEntry.objectType);
      if (!obj) errors.push({ file: specEntry.file, reason: `未找到与列结构匹配的对象:该表列为 ${parseHeader(csv).filter(h => h && h !== specEntry.idColumn).join('、')};请核对对象属性名与源表列名逐字一致` });
    }
    if (errors.length > 0) return { outcome: 'failed', imports: [], errors };
    const r = await importSource(sourceDir, this.storage, def, spec);
    if (r.errors.length > 0) { await this.resetData(); return { outcome: 'failed', imports: r.imports, errors: r.errors }; }
    return { outcome: 'loaded', imports: r.imports, errors: [] };
  }
  async propose(input) {
    await this.ready();
    const def = this.ontology?.actions.find(a => a.name === input.action);
    if (!def) throw new Error(`no such action: ${input.action}`);
    const existing = (await this.queue.list()).filter(c => c.action === input.action && (c.status === 'pending' || c.status === 'approved'));
    for (const c of existing) {
      const a = JSON.stringify(c.params ?? {});
      const b = JSON.stringify(input.params ?? {});
      if (a === b) throw new Error(`已有内容相同的候选操作待批准(编号 ${c.id}),请勿重复提交;请用户用「审核候选 ${c.id}」发起批准或驳回。`);
    }
    // submitterSession:提交方会话 id(agent 会话),审批后据此向提交方投递结果通知。
    const id = await this.queue.propose({ ...input, level: def.level, owner: this.currentRole, submitterSession: input.submitterSession });
    await this.audit.appendProposal({ objectType: def.objectType, objectId: id, actor: 'agent', at: new Date().toISOString(), detail: { action: input.action, params: input.params, reasoning: input.reasoning, evidence: input.evidence, affected: affectedOf(def, input.params) } });
    return id;
  }
  async approve(id, actor) {
    await this.ready(); await this.queue.approve(id, actor);
    const c = (await this.queue.list()).find(x => x.id === id);
    const def = this.ontology?.actions.find(a => a.name === c?.action);
    await this.audit.appendDecision({ objectType: c?.action ?? '', objectId: id, actor, at: new Date().toISOString(), detail: { decision: 'approve', affected: affectedOf(def, c?.params ?? {}) } });
  }
  async reject(id, actor, reason) {
    await this.ready(); await this.queue.reject(id, actor, reason);
    const c = (await this.queue.list()).find(x => x.id === id);
    await this.audit.appendDecision({ objectType: c?.action ?? '', objectId: id, actor, at: new Date().toISOString(), detail: { decision: 'reject', reason } });
  }
  async revoke(id, actor, reason) { await this.ready(); await this.queue.revoke(id, actor, reason); }
  async expire() { await this.ready(); return this.queue.expireOverdue(); }
  async disposeCandidate(id, note) { await this.ready(); await this.queue.dispose(id, note); }
  async auditQuery(filter) { await this.ready(); return this.audit.query(filter); }
  async proposeDefinitions(entries, submitterSession) {
    await this.ready();
    if (this.mode !== 'admin') throw new Error('当前是业务模式:本体定义的管理(生成/修改/删除)需先在本体工作台切换到本体管理模式后再操作(对话中不切换)。');
    // 提交即校验:动作字段引用必须存在于(当前本体 + 同批新对象)中,坏候选不进队列
    const batchObjects = entries.filter(e => e.kind === 'object').map(e => e.content);
    const merged = {
      objects: [...(this.ontology?.objects ?? []), ...batchObjects],
      links: [...(this.ontology?.links ?? []), ...entries.filter(e => e.kind === 'link').map(e => e.content)],
      actions: [...(this.ontology?.actions ?? []), ...entries.filter(e => e.kind === 'action').map(e => e.content)],
    };
    const crossErrors = validateFieldReferences(merged);
    if (crossErrors.length > 0) throw new Error(`字段引用校验未通过:${crossErrors.join(';')}。请按真实字段名重新生成后再提交。`);
    return this.proposeDefinitionsUnchecked(entries, submitterSession);
  }
  async proposeDefinitionsUnchecked(entries, submitterSession) {
    for (const e of entries) { if (!e.evidence) throw new Error(`definition entry ${e.id} requires evidence`); }
    const byId = new Map(entries.map(e => [e.id, { ...e, status: 'pending', submitterSession }]));
    this.definitionProposals = [...this.definitionProposals.filter(p => !byId.has(p.id)), ...byId.values()];
    await writeFile(this.definitionFile, JSON.stringify(this.definitionProposals));
    return entries.map(e => e.id);
  }
  async listDefinitionProposals() { await this.ready(); return [...this.definitionProposals]; }
  async reviewDefinitions(decisions, actor) {
    await this.ready();
    const result = reviewProposal(this.definitionProposals, decisions, this.ontology ?? undefined);
    const { applied, errors, reviewed, changes } = result;
    if (errors.length === 0) {
      await this.storage.saveOntology(applied);
      this.ontology = applied;
      this.refreshPermissions();
      this.definitionProposals = reviewed.filter(e => e.status === 'pending');
      await writeFile(this.definitionFile, JSON.stringify(this.definitionProposals));
      for (const ch of changes) {
        await this.audit.appendDecision({ objectType: 'ontology', objectId: ch.id, actor, at: new Date().toISOString(), detail: { before: ch.before, after: ch.after } });
      }
    }
    return result;
  }
}
