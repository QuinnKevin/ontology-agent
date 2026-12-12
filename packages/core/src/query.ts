import type { Storage } from './storage.ts';

export interface Instance { id: string; props: Record<string, unknown>; }
export type Filter = Record<string, string | number | { in: (string | number)[] }>;
export interface QueryEngine { get(type: string, id: string): Promise<Instance | null>; find(type: string, filter: Filter): Promise<Instance[]>; }

export function createQueryEngine(storage: Storage): QueryEngine {
  const scanAll = async (type: string): Promise<Instance[]> => {
    const rows: Instance[] = [];
    for await (const r of storage.scan(type)) rows.push(r);
    return rows;
  };
  const matches = (inst: Instance, filter: Filter) => Object.entries(filter).every(([k, v]) => {
    const actual = inst.props[k];
    if (typeof v === 'object' && v !== null && 'in' in v) return (v.in as (string | number)[]).includes(actual as string | number);
    return actual === v;
  });
  return {
    async get(type, id) { const rows = await scanAll(type); return rows.find(r => r.id === id) ?? null; },
    async find(type, filter) { const rows = await scanAll(type); return rows.filter(i => matches(i, filter)); },
  };
}