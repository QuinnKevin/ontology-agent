import type { Storage } from './storage.ts';
export interface Instance {
    id: string;
    props: Record<string, unknown>;
}
export type Filter = Record<string, string | number | {
    in: (string | number)[];
}>;
export interface QueryEngine {
    get(type: string, id: string): Promise<Instance | null>;
    find(type: string, filter: Filter): Promise<Instance[]>;
}
export declare function createQueryEngine(storage: Storage): QueryEngine;
