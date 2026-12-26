import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { accessibleObjects, buildAbility, rowCondition, visibleFields } from '../src/permissions/ability.ts';
import { FilterError, composeWhere } from '../src/permissions/row-filter.ts';
import type { OntologyDef } from '../src/ontology/repository.ts';

const ontology = JSON.parse(readFileSync(new URL('./fixtures/mini-ontology.json', import.meta.url), 'utf8')) as OntologyDef;

const sales = {
  objectGrants: [{ objectName: 'order', rowFilter: { owner: '王强' }, visibleProps: ['order_no', 'owner', 'total_amount_usd'] }],
  actionGrants: [] as string[],
};
const manager = {
  objectGrants: [{ objectName: 'order', rowFilter: null, visibleProps: null }],
  actionGrants: ['approve-order'],
};
const nobody = { objectGrants: [], actionGrants: [] as string[] };

describe('ability from grants (CASL)', () => {
  it('exposes only object types with an object grant', () => {
    expect(accessibleObjects(buildAbility(sales), ontology)).toEqual(['order']);
    expect(accessibleObjects(buildAbility(manager), ontology)).toEqual(['order']);
    expect(accessibleObjects(buildAbility(nobody), ontology)).toEqual([]);
  });

  it('visibleFields respects visibleProps; null means all properties', () => {
    expect(visibleFields(buildAbility(sales), ontology, 'order')).toEqual(['order_no', 'owner', 'total_amount_usd']);
    expect(visibleFields(buildAbility(manager), ontology, 'order')).toEqual(['order_no', 'customer_id', 'owner', 'total_amount_usd', 'cost_usd']);
    expect(visibleFields(buildAbility(nobody), ontology, 'order')).toEqual([]);
  });

  it('rowCondition returns the object grant condition, or null when unrestricted', () => {
    expect(rowCondition(buildAbility(sales), 'order')).toEqual({ owner: '王强' });
    expect(rowCondition(buildAbility(manager), 'order')).toBeNull();
    expect(() => rowCondition(buildAbility(nobody), 'order')).toThrow();
  });

  it('treats an empty visibleProps list as no access instead of crashing CASL', () => {
    const grants = {
      objectGrants: [{ objectName: 'order', rowFilter: null, visibleProps: [] as string[] }],
      actionGrants: [] as string[],
    };
    expect(() => buildAbility(grants)).not.toThrow();
    expect(accessibleObjects(buildAbility(grants), ontology)).toEqual([]);
  });

  it('action grants allow approving only the granted actions', () => {
    expect(buildAbility(manager).can('approve', 'action:approve-order')).toBe(true);
    expect(buildAbility(sales).can('approve', 'action:approve-order')).toBe(false);
  });
});

describe('composeWhere (row-level filter)', () => {
  it('returns null when there is no condition', () => {
    expect(composeWhere(null, null)).toBeNull();
    expect(composeWhere(null, undefined)).toBeNull();
    expect(composeWhere(null, {})).toBeNull();
  });

  it('turns equality and $in into parameterized SQL', () => {
    const w = composeWhere({ owner: '王强' }, null);
    expect(w).not.toBeNull();
    expect(w!.whereSql).toContain('json_extract');
    expect(w!.whereSql).toContain('=');
    expect(w!.params).toContain('王强');
    const w2 = composeWhere(null, { owner: { $in: ['王强', '李四'] } });
    expect(w2!.whereSql).toContain(' IN ');
    expect(w2!.params).toEqual(expect.arrayContaining(['王强', '李四']));
  });

  it('ANDs the grant condition with the user filter — a user filter cannot relax it', () => {
    const w = composeWhere({ owner: '王强' }, { owner: '李四' });
    expect(w!.whereSql).toContain(' AND ');
    expect(w!.params).toEqual(expect.arrayContaining(['王强', '李四']));
  });

  it('binds boolean values as SQLite 0/1 instead of letting better-sqlite3 throw', () => {
    const w = composeWhere(null, { owner: true });
    expect(w!.params).toContain(1);
  });

  it('rejects unsupported operators and malformed conditions with FilterError', () => {
    expect(() => composeWhere(null, { owner: { $ne: '李四' } })).toThrow(FilterError);
    expect(() => composeWhere(null, { owner: { $in: 'not-an-array' } })).toThrow(FilterError);
    expect(() => composeWhere(null, { owner: { nested: true } })).toThrow(FilterError);
    expect(() => composeWhere(null, { 'bad field': 'x' })).toThrow(FilterError);
  });
});
