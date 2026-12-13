import { mkdir, appendFile, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { OntologyDef } from './model.ts';

export class DuplicateIdError extends Error {
  constructor(id: string) { super(`duplicate id: ${id}`); this.name = 'DuplicateIdError'; }
}

export class InstanceNotFoundError extends Error {
  constructor(type: string, id: string) { super(`instance not found: ${type}:${id}`); this.name = 'InstanceNotFoundError'; }
}

export interface Storage {
  dir: string;
  loadOntology(): Promise<OntologyDef | null>;
  saveOntology(def: OntologyDef): Promise<void>;
  appendInstance(type: string, id: string, props: Record<string, unknown>): Promise<void>;
  updateInstance(type: string, id: string, props: Record<string, unknown>): Promise<void>;
  scan(type: string): AsyncIterable<{ id: string; props: Record<string, unknown> }>;
  reset(): Promise<void>;
}

export async function openStorage(dir: string): Promise<Storage> {
  const instDir = join(dir, 'instances');
  await mkdir(instDir, { recursive: true });
  const ids = new Map<string, Set<string>>();
  let ontologyLoaded = false;
  let ontology: OntologyDef | null = null;
  const fileOf = (type: string) => join(instDir, encodeURIComponent(type) + '.jsonl');
  const scan = async function* (type: string) {
    let content: string;
    try { content = await readFile(fileOf(type), 'utf8'); } catch { return; }
    for (const line of content.split('\n')) {
      if (!line.trim()) continue;
      try { const o = JSON.parse(line); yield { id: String(o.id), props: (o.props ?? {}) as Record<string, unknown> }; } catch { /* skip bad line */ }
    }
  };
  return {
    dir,
    async loadOntology() {
      if (!ontologyLoaded) {
        try { ontology = JSON.parse(await readFile(join(dir, 'ontology.json'), 'utf8')); } catch { ontology = null; }
        ontologyLoaded = true;
      }
      return ontology;
    },
    async saveOntology(def) { await writeFile(join(dir, 'ontology.json'), JSON.stringify(def, null, 2)); ontology = def; ontologyLoaded = true; },
    async appendInstance(type, id, props) {
      let set = ids.get(type);
      if (!set) {
        set = new Set<string>();
        for await (const r of scan(type)) set.add(r.id);
        ids.set(type, set);
      }
      if (set.has(id)) throw new DuplicateIdError(id);
      set.add(id);
      await appendFile(fileOf(type), JSON.stringify({ id, props }) + '\n');
    },
    async updateInstance(type, id, props) {
      let content: string;
      try { content = await readFile(fileOf(type), 'utf8'); } catch { throw new InstanceNotFoundError(type, id); }
      const lines = content.split('\n');
      let found = false;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line.trim()) continue;
        try {
          const o = JSON.parse(line);
          if (String(o.id) === id) {
            o.props = { ...(o.props ?? {}), ...props };
            lines[i] = JSON.stringify(o);
            found = true;
            break;
          }
        } catch { /* keep unparseable line verbatim */ }
      }
      if (!found) throw new InstanceNotFoundError(type, id);
      await writeFile(fileOf(type), lines.join('\n'));
    },
    scan,
    async reset() { await rm(instDir, { recursive: true, force: true }); await mkdir(instDir, { recursive: true }); ids.clear(); },
  };
}
