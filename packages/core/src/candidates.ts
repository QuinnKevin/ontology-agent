import type { ConsequenceLevel } from './model.ts';
import type { Storage } from './storage.ts';
import { appendFile, readFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export type CandidateStatus = 'pending'|'approved'|'rejected'|'expired'|'revoked'|'executing'|'succeeded'|'failed'|'disposed';
export interface Decision { kind: 'approve'|'reject'|'revoke'|'dispose'; actor: string; reason?: string; at: string; }
export interface Candidate {
  id: string; action: string; params: Record<string, unknown>;
  evidence: { ref: string; note?: string }[]; reasoning: string;
  level: ConsequenceLevel; status: CandidateStatus; sourceKey?: string; owner?: string;
  /** 提交方会话 id(agent 会话),审批后用于向其投递结果通知;存量数据无此字段。 */
  submitterSession?: string;
  createdAt: number; ttlMs: number; decisions: Decision[]; nooneAvailable?: boolean;
  duplicate?: boolean; execution?: { changes: unknown; idempotencyKey?: string; at: string; error?: string };
}
export class StateError extends Error { constructor(m: string) { super(m); this.name = 'StateError'; } }
export class PermissionError extends Error { constructor(m: string) { super(m); this.name = 'PermissionError'; } }
export class ValidationError extends Error { constructor(m: string) { super(m); this.name = 'ValidationError'; } }
export class IdempotencyError extends Error { constructor(m: string) { super(m); this.name = 'IdempotencyError'; } }

export interface ProposeInput { action: string; params: Record<string, unknown>; evidence: { ref: string; note?: string }[]; reasoning: string; level: ConsequenceLevel; sourceKey?: string; owner?: string; submitterSession?: string; }
export interface CandidateQueue {
  propose(input: ProposeInput): Promise<string>;
  approve(id: string, actor: string): Promise<void>;
  reject(id: string, actor: string, reason: string): Promise<void>;
  revoke(id: string, actor: string, reason: string): Promise<void>;
  markExecuting(id: string): Promise<void>;
  succeed(id: string, changes: unknown, idempotencyKey?: string): Promise<void>;
  fail(id: string, error: string): Promise<void>;
  dispose(id: string, note: string): Promise<void>;
  list(): Promise<Candidate[]>;
  expireOverdue(now?: number): Promise<number>;
  isExecuted(idempotencyKey: string): Promise<boolean>;
}

const DEFAULT_TTL = 24 * 60 * 60 * 1000;

export interface ValidationGate { passed: boolean; differences: { rule: string; expected: unknown; actual: unknown }[]; }
export function createCandidateQueue(storage: Storage, opts: { ttlMs?: number; canApprove?: (actor: string, action: string) => boolean; canRevoke?: (actor: string, action: string) => boolean; validate?: (action: string, params: Record<string, unknown>) => Promise<ValidationGate> } = {}): CandidateQueue {
  const ttlMs = opts.ttlMs ?? DEFAULT_TTL;
  const canApprove = opts.canApprove ?? (() => true);
  const canRevoke = opts.canRevoke ?? canApprove;
  const dir = storage.dir;
  const file = () => join(dir, 'candidates.jsonl');
  let initialized: Promise<void> | null = null;
  const map = new Map<string, Candidate>();
  const execKeys = new Set<string>();
  const ensure = async () => {
    if (initialized) return initialized;
    initialized = (async () => {
      await mkdir(dir, { recursive: true });
      try {
        const content = await readFile(file(), 'utf8');
        for (const line of content.split('\n')) {
          if (!line.trim()) continue;
          try { const r = JSON.parse(line) as { id: string; c: Candidate }; map.set(r.id, r.c); if (r.c.execution?.idempotencyKey) execKeys.add(r.c.execution.idempotencyKey); } catch { /* skip */ }
        }
      } catch { /* no file yet */ }
    })();
    return initialized;
  };
  const persist = async (c: Candidate) => { map.set(c.id, c); await appendFile(file(), JSON.stringify({ id: c.id, c }) + '\n'); };
  const get = async (id: string) => { await ensure(); const c = map.get(id); if (!c) throw new StateError(`candidate not found: ${id}`); return c; };
  const locks = new Map<string, Promise<unknown>>();
  const mutate = async (id: string, fn: (c: Candidate) => void) => { await ensure(); const prev = locks.get(id) ?? Promise.resolve(); let release!: () => void; const gate = new Promise<void>(r => { release = r; }); locks.set(id, prev.then(() => gate)); await prev; try { const c = map.get(id); if (!c) throw new StateError(`candidate not found: ${id}`); const copy = JSON.parse(JSON.stringify(c)) as Candidate; fn(copy); await persist(copy); return copy; } finally { release(); } };
  const now = () => new Date().toISOString();
  return {
    async propose(input) {
      await ensure();
      if (input.sourceKey) {
        for (const c of map.values()) {
          if (c.sourceKey === input.sourceKey && c.status === 'pending') {
            await mutate(c.id, x => { x.duplicate = true; });
            return c.id;
          }
        }
      }
      if (opts.validate) {
        const r = await opts.validate(input.action, input.params);
        if (!r.passed) throw new ValidationError(`validation failed: ${JSON.stringify(r.differences)}`);
      }
      const id = randomUUID();
      await persist({
        id, action: input.action, params: input.params, evidence: input.evidence, reasoning: input.reasoning,
        level: input.level, status: 'pending', sourceKey: input.sourceKey, owner: input.owner, submitterSession: input.submitterSession,
        createdAt: Date.now(), ttlMs, decisions: [],
      });
      return id;
    },
    async approve(id, actor) {
      await mutate(id, c => {
        if (c.status !== 'pending') throw new StateError(`cannot approve from ${c.status}`);
        if (c.evidence.length === 0) throw new ValidationError('candidate has no evidence');
        if (!canApprove(actor, c.action)) throw new PermissionError(`actor ${actor} cannot approve ${c.action}`);
        c.status = 'approved'; c.decisions.push({ kind: 'approve', actor, at: now() });
      });
    },
    async reject(id, actor, reason) {
      const c = await get(id);
      if (c.status !== 'pending') throw new StateError(`cannot reject from ${c.status}`);
      if (!reason.trim()) throw new ValidationError('reject requires a reason');
      await mutate(id, x => { x.status = 'rejected'; x.decisions.push({ kind: 'reject', actor, reason, at: now() }); });
    },
    async revoke(id, actor, reason) {
      await mutate(id, c => {
        if (c.status !== 'approved') throw new StateError(`cannot revoke from ${c.status}`);
        if (!reason.trim()) throw new ValidationError('revoke requires a reason');
        if (!canRevoke(actor, c.action)) throw new PermissionError(`actor ${actor} cannot revoke ${c.action}`);
        c.status = 'revoked'; c.decisions.push({ kind: 'revoke', actor, reason, at: now() });
      });
    },
    async markExecuting(id) {
      const c = await get(id);
      if (c.status !== 'approved') throw new StateError(`cannot execute from ${c.status}`);
      await mutate(id, x => { x.status = 'executing'; });
    },
    async succeed(id, changes, idempotencyKey) {
      const c = await get(id);
      if (c.status !== 'executing') throw new StateError(`cannot succeed from ${c.status}`);
      if (c.level === 'external-effect' && !idempotencyKey) throw new ValidationError('external-effect succeed requires idempotencyKey');
      if (idempotencyKey && execKeys.has(idempotencyKey)) throw new IdempotencyError(`already executed: ${idempotencyKey}`);
      await mutate(id, x => { x.status = 'succeeded'; x.execution = { changes, idempotencyKey, at: now() }; });
      if (idempotencyKey) execKeys.add(idempotencyKey);
    },
    async fail(id, error) {
      const c = await get(id);
      if (c.status !== 'executing') throw new StateError(`cannot fail from ${c.status}`);
      await mutate(id, x => { x.status = 'failed'; x.execution = { ...(x.execution ?? { changes: null }), error, at: now() }; });
    },
    async dispose(id, note) {
      const c = await get(id);
      if (c.status !== 'failed') throw new StateError(`cannot dispose from ${c.status}`);
      await mutate(id, x => { x.status = 'disposed'; x.decisions.push({ kind: 'dispose', actor: '', reason: note, at: now() }); });
    },
    async list() { await ensure(); return [...map.values()]; },
    async expireOverdue(nowTs) {
      await ensure();
      const t = nowTs ?? Date.now();
      let n = 0;
      for (const c of [...map.values()]) {
        if (c.status === 'pending' && t >= c.createdAt + c.ttlMs) {
          await mutate(c.id, x => { x.status = 'expired'; x.nooneAvailable = true; });
          n++;
        }
      }
      return n;
    },
    async isExecuted(key) { await ensure(); return execKeys.has(key); },
  };
}
