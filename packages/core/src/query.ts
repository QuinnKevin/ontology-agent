import type { Storage } from './storage.ts';

export interface Instance { id: string; props: Record<string, unknown>; }
export type Filter = Record<string, string | number | { in: (string | number)[] }>;
export interface QueryEngine { get(type: string, id: string): Promise<Instance | null>; find(type: string, filter: Filter): Promise<Instance[]>; }

export function createQueryEngine(storage: Storage): QueryEngine {
  const index = new Map<string, Map<string, Instance>>();
  const loaded = new Set<string>();
  const ensure = async (type: string) => {
    if (loaded.has(type)) return;
    const m = new Map<string, Instance>();
    for await (const r of storage.scan(type)) m.set(r.id, r);
    index.set(type, m);
    loaded.add(type);
  };
  const matches = (inst: Instance, filter: Filter) => Object.entries(filter).every(([k, v]) => {
    const actual = inst.props[k];
    if (typeof v === 'object' && v !== null && 'in' in v) return (v.in as (string | number)[]).includes(actual as string | number);
    return actual === v;
  });
  return {
    async get(type, id) { await ensure(type); return index.get(type)!.get(id) ?? null; },
    async find(type, filter) { await ensure(type); return [...index.get(type)!.values()].filter(i => matches(i, filter)); },
  };
}