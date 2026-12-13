export declare const moneyMultiply: (a: string | number, b: string | number) => string;
export declare const moneyAdd: (a: string | number, b: string | number) => string;
/** 先填默认值,再按公式计算并覆盖参数;返回新参数对象(引擎算,不采信候选参数)。 */
export declare function applyCalcAndDefaults(def: {
    functions?: unknown[];
}, params: Record<string, unknown>): Record<string, unknown>;
