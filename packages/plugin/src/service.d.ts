import type { Filter, OntologyDef, RoleDef, Candidate, ProposalEntry, ReviewDecision, ActionFunction } from '@agent-platform/core';
export interface OntologyServiceOptions { dataDir: string; roles: RoleDef[]; initialRole?: string; }
export interface ProposeInput { action: string; params: Record<string, unknown>; evidence: { ref: string; note?: string }[]; reasoning: string; sourceKey?: string; submitterSession?: string; }
export interface Row { id: string; props: Record<string, unknown>; }
export class OntologyService {
  constructor(opts: OntologyServiceOptions);
  readonly dataDir: string;
  currentRole: string;
  switchRole(role: string): void;
  switchMode(mode: 'business' | 'admin'): void;
  mode: 'business' | 'admin';
  loadOntology(): Promise<OntologyDef | null>;
  saveOntology(def: OntologyDef): Promise<void>;
  importCsv(csvText: string, mapping: Record<string, string>, targetType: string, def?: OntologyDef): Promise<{ imported: number; skipped: { line: number; reason: string }[]; errors: { line: number; reason: string }[] }>;
  query(type: string, filter: Filter, role: string): Promise<Row[]>;
  get(type: string, id: string, role: string): Promise<Row | null>;
  listCandidates(): Promise<Candidate[]>;
  propose(input: ProposeInput): Promise<string>;
  approve(id: string, actor: string): Promise<void>;
  reject(id: string, actor: string, reason: string): Promise<void>;
  revoke(id: string, actor: string, reason: string): Promise<void>;
  expire(): Promise<number>;
  disposeCandidate(id: string, note: string): Promise<void>;
  executeCandidate(id: string): Promise<{ id: string; status: string; changes?: unknown[]; error?: string }>;
  runFunctions(def: { objectType: string; functions: ActionFunction[] }, params: Record<string, unknown>): Promise<unknown[]>;
  resetAll(): Promise<void>;
  resetData(): Promise<void>;
  previewScenario(sourceDir: string): Promise<{ tables: { table: string; file: string; columns: { name: string; type: string }[]; sample: string[] }[]; domainNote: string }>;
  importScenario(sourceDir: string, spec?: { file: string; objectType: string; idColumn?: string }[], defOverride?: unknown): Promise<{ outcome: 'loaded' | 'failed'; imports: { objectType: string; result: unknown }[]; errors: { file?: string; line?: number; reason: string }[] }>;
  loadScenario(scenarioDir: string): Promise<{ outcome: 'loaded' | 'failed'; cleared: boolean; entries: ProposalEntry[]; imports: { objectType: string; result: unknown }[]; errors: { file?: string; line?: number; reason: string }[]; ids: string[] }>;
  auditQuery(filter: { objectType?: string; objectId?: string; actor?: string; from?: string; to?: string }): Promise<unknown[]>;
  proposeDefinitions(entries: ProposalEntry[], submitterSession?: string): Promise<string[]>;
  listDefinitionProposals(): Promise<ProposalEntry[]>;
  reviewDefinitions(decisions: ReviewDecision[], actor: string): Promise<{ applied: OntologyDef; errors: string[]; reviewed: ProposalEntry[]; changes: unknown[] }>;
}
