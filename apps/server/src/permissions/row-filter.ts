export class FilterError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FilterError';
  }
}

export interface WhereClause {
  whereSql: string;
  params: unknown[];
}

const FIELD_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

const isPrimitive = (v: unknown): v is string | number | boolean =>
  typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

// better-sqlite3 cannot bind JS booleans; json_extract returns 0/1 for JSON booleans.
const toSqlValue = (v: string | number | boolean): string | number =>
  typeof v === 'boolean' ? (v ? 1 : 0) : v;

const addConditionEntries = (cond: Record<string, unknown>, parts: string[], params: unknown[]): void => {
  for (const [field, value] of Object.entries(cond)) {
    if (!FIELD_RE.test(field)) throw new FilterError(`invalid filter field: ${field}`);
    if (isPrimitive(value)) {
      parts.push('json_extract("props", ?) = ?');
      params.push(`$.${field}`, toSqlValue(value));
      continue;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const keys = Object.keys(value);
      if (keys.length !== 1 || keys[0] !== '$in') throw new FilterError('unsupported filter operator');
      const list = (value as { $in?: unknown }).$in;
      if (!Array.isArray(list) || list.length === 0 || list.some((v) => !isPrimitive(v))) {
        throw new FilterError('$in expects a non-empty array of primitives');
      }
      parts.push(`json_extract("props", ?) IN (${list.map(() => '?').join(', ')})`);
      params.push(`$.${field}`, ...list.map(toSqlValue));
      continue;
    }
    throw new FilterError(`unsupported filter value for ${field}`);
  }
};

/**
 * AND the role row condition with the caller-supplied filter.
 * The caller filter can only narrow the result; it can never replace the role condition.
 * Returns null when no condition is present (no WHERE clause).
 */
export function composeWhere(
  rowCondition: Record<string, unknown> | null | undefined,
  userFilter: Record<string, unknown> | null | undefined,
): WhereClause | null {
  if (userFilter !== null && userFilter !== undefined) {
    if (typeof userFilter !== 'object' || Array.isArray(userFilter)) throw new FilterError('filter must be an object');
  }
  const parts: string[] = [];
  const params: unknown[] = [];
  if (rowCondition) addConditionEntries(rowCondition, parts, params);
  if (userFilter) addConditionEntries(userFilter, parts, params);
  if (parts.length === 0) return null;
  return { whereSql: parts.join(' AND '), params };
}
