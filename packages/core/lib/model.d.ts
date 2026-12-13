export type PropertyType = 'text' | 'number' | 'money' | 'date' | 'reference';
export interface PropertyDef {
    name: string;
    type: PropertyType;
    required: boolean;
    refType?: string;
    sourceColumn?: string;
    displayName?: string;
    allowedValues?: string[];
}
export interface ObjectTypeDef {
    name: string;
    properties: PropertyDef[];
    visibleRoles?: string[];
    displayName?: string;
}
export interface LinkDef {
    name: string;
    from: string;
    to: string;
    cardinality: '1:1' | '1:N' | 'N:M';
}
export type ConsequenceLevel = 'read' | 'internal-write' | 'external-effect';
export interface FieldRef {
    source: 'param' | 'instance';
    paramName?: string;
    type?: string;
    id?: string;
    idParam?: string;
    prop?: string;
}
export type CheckDef = {
    kind: 'equals';
    left: FieldRef;
    right: FieldRef;
} | {
    kind: 'in-range';
    field: FieldRef;
    min?: number;
    max?: number;
};
export interface ParamDef {
    name: string;
    type: PropertyType;
    required: boolean;
}
export type ActionFunction = 'create-instance' | 'update-instance' | {
    fn: 'create-instance' | 'update-instance';
    objectType?: string;
    idParam?: string;
    props?: Record<string, unknown>;
} | {
    fn: 'state-transition';
    objectType?: string;
    idParam: string;
    field?: string;
    from?: string[];
    to: string;
} | {
    fn: 'calculate';
    field: string;
    op: 'multiply' | 'add';
    a: {
        param?: string;
        value?: string | number;
    };
    b: {
        param?: string;
        value?: string | number;
    };
} | {
    fn: 'fill-default';
    param: string;
    value: unknown;
};
export interface ActionDef {
    name: string;
    objectType: string;
    params: ParamDef[];
    checks: CheckDef[];
    level: ConsequenceLevel;
    functions: ActionFunction[];
    affected?: {
        objectType: string;
        idParam: string;
    }[];
    preconditions?: {
        objectType: string;
        idParam: string;
        field: string;
        in: string[];
    }[];
    approvalRoles?: string[];
}
export interface OntologyDef {
    objects: ObjectTypeDef[];
    links: LinkDef[];
    actions: ActionDef[];
}
export declare const FUNCTION_CATALOG: readonly ['create-instance', 'update-instance', 'state-transition', 'calculate', 'condition-branch', 'fill-default'];
export declare function validateOntology(def: OntologyDef): {
    errors: string[];
};
