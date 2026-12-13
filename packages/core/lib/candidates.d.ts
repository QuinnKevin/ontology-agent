import type { ConsequenceLevel } from './model.ts';
import type { Storage } from './storage.ts';
export type CandidateStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'revoked' | 'executing' | 'succeeded' | 'failed' | 'disposed';
export interface Decision {
    kind: 'approve' | 'reject' | 'revoke' | 'dispose';
    actor: string;
    reason?: string;
    at: string;
}
export interface Candidate {
    id: string;
    action: string;
    params: Record<string, unknown>;
    evidence: {
        ref: string;
        note?: string;
    }[];
    reasoning: string;
    level: ConsequenceLevel;
    status: CandidateStatus;
    sourceKey?: string;
    owner?: string;
    createdAt: number;
    ttlMs: number;
    decisions: Decision[];
    nooneAvailable?: boolean;
    duplicate?: boolean;
    execution?: {
        changes: unknown;
        idempotencyKey?: string;
        at: string;
        error?: string;
    };
}
export declare class StateError extends Error {
    constructor(m: string);
}
export declare class PermissionError extends Error {
    constructor(m: string);
}
export declare class ValidationError extends Error {
    constructor(m: string);
}
export declare class IdempotencyError extends Error {
    constructor(m: string);
}
export interface ProposeInput {
    action: string;
    params: Record<string, unknown>;
    evidence: {
        ref: string;
        note?: string;
    }[];
    reasoning: string;
    level: ConsequenceLevel;
    sourceKey?: string;
    owner?: string;
}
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
export interface ValidationGate {
    passed: boolean;
    differences: {
        rule: string;
        expected: unknown;
        actual: unknown;
    }[];
}
export declare function createCandidateQueue(storage: Storage, opts?: {
    ttlMs?: number;
    canApprove?: (actor: string, action: string) => boolean;
    canRevoke?: (actor: string, action: string) => boolean;
    validate?: (action: string, params: Record<string, unknown>) => Promise<ValidationGate>;
}): CandidateQueue;
