import type { Storage } from './storage.ts';
import type { OntologyDef } from './model.ts';
export interface ImportResult {
    imported: number;
    skipped: {
        line: number;
        reason: string;
    }[];
    errors: {
        line: number;
        reason: string;
    }[];
}
export declare function importCsv(csvText: string, mapping: Record<string, string>, storage: Storage, targetType: string, def?: OntologyDef, idColumn?: string): Promise<ImportResult>;
