import { type OntologyDef } from './model.ts';
export type ProposalKind = 'object' | 'property' | 'link' | 'action';
export interface ProposalEntry {
    id: string;
    kind: ProposalKind;
    content: unknown;
    evidence?: string;
    status?: 'pending' | 'accepted' | 'modified' | 'rejected';
    modifiedContent?: unknown;
    reason?: string;
}
export interface ReviewDecision {
    id: string;
    decision: 'accept' | 'reject';
    modifiedContent?: unknown;
    reason?: string;
}
export interface ReviewChange {
    id: string;
    decision: 'accept' | 'reject';
    before?: unknown;
    after?: unknown;
}
export interface ReviewResult {
    applied: OntologyDef;
    errors: string[];
    reviewed: ProposalEntry[];
    changes: ReviewChange[];
}
export declare function reviewProposal(entries: ProposalEntry[], decisions: ReviewDecision[], current?: OntologyDef): ReviewResult;
