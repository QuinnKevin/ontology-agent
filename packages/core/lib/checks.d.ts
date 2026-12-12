import type { CheckDef } from './model.ts';
import type { QueryEngine } from './query.ts';
export interface CheckResult {
    passed: boolean;
    differences: {
        rule: string;
        expected: unknown;
        actual: unknown;
    }[];
}
export declare function runChecks(checks: CheckDef[], params: Record<string, unknown>, engine: QueryEngine): Promise<CheckResult>;
