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
  level: ConsequenceLevel; status: CandidateStatus; sourceKey?: string;
  createdAt: number; ttlMs: number; decisions: Decision[]; nooneAvailable?: boolean;
  duplicate?: boolean; execution?: { changes: unknown; idempotencyKey?: string; at: string; error?: string };
}
export class StateError extends Error { constructor(m: string) { super(m); this.name = 'StateError'; } }
export class PermissionError extends Error { constructor(m: string) { super(m); this.name = 'PermissionError'; } }
export class ValidationError extends Error { constructor(m: string) { super(m); this.name = 'ValidationError'; } }

export interface ProposeInput { action: string; params: Record<string, unknown>; evidence: { ref: string; note?: string }[]; reasoning: string; level: ConsequenceLevel; sourceKey?: string; }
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
}

const DEFAULT_TTL = 24 * 60 * 60 * 1000;

export function createCandidateQueue(storage: Storage, opts: { ttlMs?: number; canApprove?: (actor: string, action: string) => boolean } = {}): CandidateQueue {
  const ttlMs = opts.ttlMs ?? DEFAULT_TTL;
  const canApprove = opts.canApprove ?? (() => true);
  const dir = storage.dir;
  const file = () => join(dir, 'candidates.jsonl');
  let initialized: Promise<void> | null = null;
  const map = new Map<string, Candidate>();
  const ensure = async () => {
    if (initialized) return initialized;
    initialized = (async () => {
      await mkdir(dir, { recursive: true });
      try {
        const content = await readFile(file(), 'utf8');
        for (const line of content.split('\n')) {
          if (!line.trim()) continue;
          try { const r = JSON.parse(line) as { id: string; c: Candidate }; map.set(r.id, r.c); } catch { /* skip */ }
        }
      } catch { /* no file yet */ }
    })();
    return initialized;
  };
  const persist = async (c: Candidate) => { map.set(c.id, c); await appendFile(file(), JSON.stringify({ id: c.id, c }) + '\n'); };
  const get = async (id: string) => { await ensure(); const c = map.get(id); if (!c) throw new StateError(`candidate not found: ${id}`); return c; };
  const mutate = async (id: string, fn: (c: Candidate) => void) => { await ensure(); const c = map.get(id); if (!c) throw new StateError(`candidate not found: ${id}`); const copy = JSON.parse(JSON.stringify(c)) as Candidate; fn(copy); await persist(copy); return copy; };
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
      const id = randomUUID();
      await persist({
        id, action: input.action, params: input.params, evidence: input.evidence, reasoning: input.reasoning,
        level: input.level, status: 'pending', sourceKey: input.sourceKey,
        createdAt: Date.now(), ttlMs, decisions: [],
      });
      return id;
    },
    async approve(id, actor) {
      const c = await get(id);
      if (c.status !== 'pending') throw new StateError(`cannot approve from ${c.status}`);
      if (!canApprove(actor, c.action)) throw new PermissionError(`actor ${actor} cannot approve ${c.action}`);
      await mutate(id, x => { x.status = 'approved'; x.decisions.push({ kind: 'approve', actor, at: now() }); });
    },
    async reject(id, actor, reason) {
      const c = await get(id);
      if (c.status !== 'pending') throw new StateError(`cannot reject from ${c.status}`);
      if (!reason.trim()) throw new ValidationError('reject requires a reason');
      await mutate(id, x => { x.status = 'rejected'; x.decisions.push({ kind: 'reject', actor, reason, at: now() }); });
    },
    async revoke(id, actor, reason) {
      const c = await get(id);
      if (c.status !== 'approved') throw new StateError(`cannot revoke from ${c.status}`);
      if (!reason.trim()) throw new ValidationError('revoke requires a reason');
      await mutate(id, x => { x.status = 'revoked'; x.decisions.push({ kind: 'revoke', actor, reason, at: now() }); });
    },
    async markExecuting(id) {
      const c = await get(id);
      if (c.status !== 'approved') throw new StateError(`cannot execute from ${c.status}`);
      await mutate(id, x => { x.status = 'executing'; });
    },
    async succeed(id, changes, idempotencyKey) {
      const c = await get(id);
      if (c.status !== 'executing') throw new StateError(`cannot succeed from ${c.status}`);
      await mutate(id, x => { x.status = 'succeeded'; x.execution = { changes, idempotencyKey, at: now() }; });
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
  };
}