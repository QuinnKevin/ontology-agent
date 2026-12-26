import { appOntologyVersions } from '../db/schema.ts';
import type { AppDb } from '../db/client.ts';

export interface OntologyProperty {
  name: string;
  type?: string;
  displayName?: string;
  required?: boolean;
  [key: string]: unknown;
}
export interface OntologyObject {
  name: string;
  displayName?: string;
  properties: OntologyProperty[];
  visibleRoles?: string[];
  [key: string]: unknown;
}
export interface OntologyLink {
  name?: string;
  from: string;
  to: string;
  cardinality?: string;
  [key: string]: unknown;
}
export interface OntologyAction {
  name: string;
  objectType?: string;
  [key: string]: unknown;
}
export interface OntologyDef {
  objects: OntologyObject[];
  links?: OntologyLink[];
  actions?: OntologyAction[];
}
export interface CurrentOntology {
  version: number;
  definition: OntologyDef;
}

export function getCurrentOntology(appDb: AppDb): CurrentOntology | null {
  const row = appDb.sqlite
    .prepare('SELECT version, definition FROM app_ontology_versions ORDER BY version DESC LIMIT 1')
    .get() as { version: number; definition: string } | undefined;
  if (!row) return null;
  return { version: row.version, definition: JSON.parse(row.definition) as OntologyDef };
}

export interface SaveOntologyOptions {
  version?: number;
  createdBy?: string | null;
}

export function saveOntologyVersion(appDb: AppDb, definition: OntologyDef, opts: SaveOntologyOptions = {}): number {
  const current = getCurrentOntology(appDb);
  const version = opts.version ?? (current ? current.version + 1 : 1);
  appDb.db
    .insert(appOntologyVersions)
    .values({
      version,
      definition: JSON.stringify(definition),
      createdAt: Date.now(),
      createdBy: opts.createdBy ?? null,
    })
    .run();
  return version;
}
