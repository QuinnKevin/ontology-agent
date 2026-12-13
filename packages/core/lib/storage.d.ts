import type { OntologyDef } from './model.ts';
export declare class DuplicateIdError extends Error {
    constructor(id: string);
}
export declare class InstanceNotFoundError extends Error {
    constructor(type: string, id: string);
}
export interface Storage {
    dir: string;
    loadOntology(): Promise<OntologyDef | null>;
    saveOntology(def: OntologyDef): Promise<void>;
    appendInstance(type: string, id: string, props: Record<string, unknown>): Promise<void>;
    updateInstance(type: string, id: string, props: Record<string, unknown>): Promise<void>;
    scan(type: string): AsyncIterable<{
        id: string;
        props: Record<string, unknown>;
    }>;
    reset(): Promise<void>;
}
export declare function openStorage(dir: string): Promise<Storage>;
