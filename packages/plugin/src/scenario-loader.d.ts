import type { OntologyDef } from '@agent-platform/core';
export interface ScenarioSpecEntry { file: string; objectType: string; idColumn?: string; }
export const SCENARIO_SPEC: ScenarioSpecEntry[];
export const DEMO_SPEC: ScenarioSpecEntry[];
export function previewSource(sourceDir: string): Promise<{ table: string; file: string; columns: { name: string; type: string }[]; sample: string[] }[]>;
export function readDomainGuide(sourceDir: string): Promise<string>;
export function matchObject(def: unknown, header: string[], idColumn: string | undefined, preferredName: string): { name: string } | null;
export function importSource(sourceDir: string, storage: unknown, def: unknown, spec?: { file: string; objectType: string; idColumn?: string }[]): Promise<{ imports: { objectType: string; result: unknown }[]; errors: { file?: string; line?: number; reason: string }[] }>;
export function validateDefinitionEntries(entries: unknown[]): string[];
export function buildDefinitionFromEntries(entries: unknown[]): OntologyDef;
export function loadScenarioFiles(scenarioDir: string, storage: unknown, entries: unknown[]): Promise<{ entries: unknown[]; imports: { objectType: string; result: { imported: number; skipped: { line: number; reason: string }[]; errors: { line: number; reason: string }[] } }[]; errors: { file?: string; line?: number; reason: string }[] }>;
export function preflightScenario(scenarioDir: string, entries: unknown[]): Promise<{ errors: { file?: string; line?: number; reason: string }[] }>;
