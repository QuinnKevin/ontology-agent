import type { OntologyService, Row } from './service.js';
export const TOOL_NAMES: string[];
export function buildSnapshot(svc: OntologyService): Promise<{ ontology: unknown; data: { objectType: string; count: number; rows: Row[] }[]; pending_definitions: unknown; candidates: unknown; current_role: string; mode: string; audit: unknown[] }>;
export function handleQuery(args: { object_type: string; filter?: Record<string, unknown>; instance_id?: string }, svc: OntologyService, role: string): Promise<{ found?: boolean; instance?: Row; count?: number; rows?: Row[] }>;
export function handleSubmitCandidate(args: { action: string; params?: Record<string, unknown>; evidence?: { ref: string; note?: string }[]; reasoning?: string }, svc: OntologyService): Promise<{ candidate_id: string; status: string; note: string }>;
export function handleListCandidates(args: unknown, svc: OntologyService): Promise<{ count: number; candidates: { id: string; action: string; status: string; level: string; createdAt: number; hasEvidence: boolean }[] }>;
export function applyApproval(svc: OntologyService, candidateId: string, role: string, outcome: string, reason?: string): Promise<{ candidate_id: string; outcome: string; status: string; note?: string }>;
export function checkEvidence(evidence: { ref: string; note?: string }[] | undefined): { status: string; note: string } | null;
export function handleProposeDefinition(args: { entries?: { id: string; kind: string; content: unknown; evidence?: string }[] }, svc: OntologyService): Promise<{ proposed_ids: string[] }>;
