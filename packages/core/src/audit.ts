import { appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Storage } from './storage.ts';

export type AuditLayer = 'proposal' | 'decision' | 'execution';
export interface AuditRecord { layer: AuditLayer; objectType: string; objectId?: string; actor?: string; at: string; detail: unknown; gap?: boolean; }
export interface AuditQuery { objectType?: string; objectId?: string; actor?: string; from?: string; to?: string; }
export type AuditEntry = Omit<AuditRecord, 'layer'>;
export interface AuditLog {
  appendProposal(rec: AuditEntry): Promise<void>;
  appendDecision(rec: AuditEntry): Promise<void>;
  appendExecution(rec: AuditEntry): Promise<void>;
  query(filter: AuditQuery): Promise<AuditRecord[]>;
}

export async function createAuditLog(storage: Storage): Promise<AuditLog> {
  const file = join(storage.dir, 'audit.jsonl');
  const append = async (layer: AuditLayer, rec: AuditEntry) => {
    await appendFile(file, JSON.stringify({ ...rec, layer }) + '\n');
  };
  return {
    appendProposal: rec => append('proposal', rec),
    appendDecision: rec => append('decision', rec),
    appendExecution: rec => append('execution', rec),
    async query(filter) {
      let content: string;
      try { content = await readFile(file, 'utf8'); } catch { return []; }
      const rows: AuditRecord[] = [];
      const affectedHit = (r: AuditRecord) => {
        const list: { objectType?: string; id?: string }[] = (r.detail as any)?.affected ?? [];
        return list.some(a => (!filter.objectType || a.objectType === filter.objectType) && (!filter.objectId || a.id === filter.objectId));
      };
      const changesHit = (r: AuditRecord) => {
        const list: { objectType?: string; id?: string }[] = (r.detail as any)?.changes ?? [];
        return list.some(c => (!filter.objectType || c.objectType === filter.objectType) && (!filter.objectId || c.id === filter.objectId));
      };
      for (const line of content.split('\n')) {
        if (!line.trim()) continue;
        try {
          const r = JSON.parse(line) as AuditRecord;
          if (filter.objectType) {
            const own = r.objectType === filter.objectType && (!filter.objectId || r.objectId === filter.objectId);
            if (!own && !affectedHit(r) && !changesHit(r)) continue;
          }
          if (filter.actor !== undefined && r.actor !== filter.actor) continue;
          if (filter.from && r.at < filter.from) continue;
          if (filter.to && r.at > filter.to) continue;
          rows.push(r);
        } catch { /* skip bad line */ }
      }
      return rows;
    },
  };
}
