import type { CheckDef } from './model.ts';
import type { QueryEngine } from './query.ts';
export interface CheckResult {
    passed: boolean;
    differences: {
        rule: string;
        expected: unknown;
        actual: unknown;
        missingSide?: 'left' | 'right';
        missingRef?: unknown;
    }[];
}
/** 状态机与前置条件守卫(引擎强制):state-transition 的 from 校验 + preconditions 的状态集合校验。 */
export declare function runGuards(def: {
    objectType?: string;
    functions?: unknown[];
    preconditions?: {
        objectType: string;
        idParam: string;
        field: string;
        in: string[];
    }[];
}, params: Record<string, unknown>, engine: QueryEngine): Promise<CheckResult>;
/** 状态流转闭环软检查:按对象+字段汇总 from/to,报出「有进无出」与「有出无进」的状态(供审核与页面展示,不作硬校验)。 */
export declare function auditOntologyClosure(def: {
    objects: {
        name: string;
    }[];
    actions: {
        objectType: string;
        functions?: unknown[];
    }[];
}): {
    objectType: string;
    field: string;
    noEntry: string[];
    noExit: string[];
}[];
export declare function runChecks(checks: CheckDef[], params: Record<string, unknown>, engine: QueryEngine): Promise<CheckResult>;
