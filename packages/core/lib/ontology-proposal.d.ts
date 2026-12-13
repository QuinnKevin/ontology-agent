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
    submitterSession?: string;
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
/** 动作定义中的实例字段引用必须存在于目标对象的属性里(生成时用实际字段名,审批时兜底校验并提示可用字段)。 */
export declare function validateFieldReferences(applied: OntologyDef): string[];
export declare function reviewProposal(entries: ProposalEntry[], decisions: ReviewDecision[], current?: OntologyDef): ReviewResult;
