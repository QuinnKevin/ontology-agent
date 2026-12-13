import { openStorage, createQueryEngine, createPermissions, createCandidateQueue, createAuditLog, runChecks, importCsv, reviewProposal } from '@agent-platform/core';
import { readFile, writeFile } from 'node:fs/promises';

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
    this.readyP = this.init();
  }
  async init() {
    this.storage = await openStorage(this.dataDir);
    this.ontology = await this.storage.loadOntology();
    this.engine = createQueryEngine(this.storage);
    this.perms = createPermissions(this.opts.roles ?? []);
    this.audit = await createAuditLog(this.storage);
    this.queue = createCandidateQueue(this.storage, {
      canApprove: (actor, action) => this.perms.canApprove(actor, action),
      canRevoke: (actor, action) => this.perms.canApprove(actor, action),
      validate: async (action, params) => {
        const def = this.ontology?.actions.find(a => a.name === action);
        if (!def || def.checks.length === 0) return { passed: true, differences: [] };
        return runChecks(def.checks, params, this.engine);
      },
    });
    this.definitionFile = this.dataDir + '/definition-proposals.json';
    try { this.definitionProposals = JSON.parse(await readFile(this.definitionFile, 'utf8')); } catch { this.definitionProposals = []; }
  }
  async ready() { await this.readyP; }
  async loadOntology() { await this.ready(); return this.storage.loadOntology(); }
  async saveOntology(def) { await this.ready(); await this.storage.saveOntology(def); this.ontology = def; }
  async importCsv(csvText, mapping, targetType) { await this.ready(); return importCsv(csvText, mapping, this.storage, targetType, this.ontology ?? undefined); }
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
      await this.audit.appendExecution({ objectType: def.objectType, objectId: id, actor: '', at: new Date().toISOString(), detail: { changes, params: c.params } });
      return { id, status: 'succeeded', changes };
    } catch (e) {
      await this.queue.fail(id, String(e));
      return { id, status: 'failed', error: String(e) };
    }
  }
  async runFunctions(def, params) {
    const changes = [];
    for (const fn of def.functions ?? []) {
      if (fn === 'create-instance') {
        const id = params.id ?? `auto-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
        const props = { ...params }; delete props.id;
        await this.storage.appendInstance(def.objectType, id, props);
        changes.push({ fn, objectType: def.objectType, id });
      } else if (fn === 'update-instance') {
        throw new Error('update-instance 未实现: 演示版仅支持 create-instance');
      } else {
        throw new Error(`unknown function: ${fn}`);
      }
    }
    return changes;
  }
  async propose(input) {
    await this.ready();
    const def = this.ontology?.actions.find(a => a.name === input.action);
    if (!def) throw new Error(`no such action: ${input.action}`);
    const id = await this.queue.propose({ ...input, level: def.level });
    await this.audit.appendProposal({ objectType: def.objectType, objectId: id, actor: 'agent', at: new Date().toISOString(), detail: { action: input.action, params: input.params, reasoning: input.reasoning, evidence: input.evidence } });
    return id;
  }
  async approve(id, actor) {
    await this.ready(); await this.queue.approve(id, actor);
    const c = (await this.queue.list()).find(x => x.id === id);
    await this.audit.appendDecision({ objectType: c?.action ?? '', objectId: id, actor, at: new Date().toISOString(), detail: { decision: 'approve' } });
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
  async proposeDefinitions(entries) {
    await this.ready();
    for (const e of entries) { if (!e.evidence) throw new Error(`definition entry ${e.id} requires evidence`); }
    const byId = new Map(entries.map(e => [e.id, { ...e, status: 'pending' }]));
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
      this.definitionProposals = reviewed.filter(e => e.status === 'pending');
      await writeFile(this.definitionFile, JSON.stringify(this.definitionProposals));
      for (const ch of changes) {
        await this.audit.appendDecision({ objectType: 'ontology', objectId: ch.id, actor, at: new Date().toISOString(), detail: { before: ch.before, after: ch.after } });
      }
    }
    return result;
  }
}
