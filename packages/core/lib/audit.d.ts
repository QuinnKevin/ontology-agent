import type { Storage } from './storage.ts';
export type AuditLayer = 'proposal' | 'decision' | 'execution';
export interface AuditRecord {
    layer: AuditLayer;
    objectType: string;
    objectId?: string;
    actor?: string;
    at: string;
    detail: unknown;
    gap?: boolean;
}
export interface AuditQuery {
    objectType?: string;
    objectId?: string;
    actor?: string;
    from?: string;
    to?: string;
}
export type AuditEntry = Omit<AuditRecord, 'layer'>;
export interface AuditLog {
    appendProposal(rec: AuditEntry): Promise<void>;
    appendDecision(rec: AuditEntry): Promise<void>;
    appendExecution(rec: AuditEntry): Promise<void>;
    query(filter: AuditQuery): Promise<AuditRecord[]>;
}
export declare function createAuditLog(storage: Storage): Promise<AuditLog>;
