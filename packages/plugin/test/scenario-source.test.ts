import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';
import { previewSource, DEMO_SPEC } from '../src/scenario-loader.js';
import { formatPreview } from '../src/business-format.js';

const writeSource = async (dir: string) => {
  await mkdir(join(dir, 'data'), { recursive: true });
  await writeFile(join(dir, '01-schema.sql'), 'CREATE TABLE customer (\n customer_id TEXT PRIMARY KEY,\n customer_name TEXT NOT NULL,\n country_code TEXT\n);\nCREATE TABLE inquiry (\n inquiry_id TEXT PRIMARY KEY,\n customer_id TEXT,\n quantity INTEGER\n);\n');
  await writeFile(join(dir, 'data', 'customer.csv'), 'customer_id,customer_name,country_code\nC-1,ACME Inc.,US\nC-2,Beta GmbH,DE\n');
  await writeFile(join(dir, 'data', 'inquiry.csv'), 'inquiry_id,customer_id,quantity\nX-1,C-1,100\n');
};

test('previewSource reads schema tables and sample rows', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'src-prev-'));
  try {
    await writeSource(dir);
    const r = await previewSource(dir);
    assert.deepEqual(r.map((t: any) => t.table), ['customer', 'inquiry']);
    assert.ok(r[0].columns.some((c: any) => c.name === 'customer_name'));
    assert.ok(r[0].sample.some((s: string) => s.includes('C-1')), JSON.stringify(r[0]));
    const text = formatPreview({ tables: r });
    assert.ok(text.includes('customer'));
    assert.ok(text.includes('原始字段名'));
    assert.ok(text.includes('ACME Inc.'));
    assert.ok(!text.includes('CREATE TABLE'));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('DEMO_SPEC covers 17 demo-data tables with id columns', () => {
  assert.equal(DEMO_SPEC.length, 17);
  for (const s of DEMO_SPEC) { assert.ok(s.file && s.objectType && s.idColumn, JSON.stringify(s)); }
});

test('importScenario refuses when ontology lacks objects and leaves data untouched', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'src-imp1-'));
  const dataDir = await mkdtemp(join(tmpdir(), 'src-imp1d-'));
  try {
    await writeSource(dir);
    const svc = new OntologyService({ dataDir: dataDir, roles: [] });
    await svc.saveOntology({ objects: [], links: [], actions: [] } as any);
    const r = await svc.importScenario(dir);
    assert.equal(r.outcome, 'failed');
    assert.ok(r.errors.length > 0 && r.errors.every((e: any) => e.reason.includes('未找到与列结构匹配的对象') || e.reason.includes('文件缺失')));
    const rows = await svc.query('customer', {}, 'sales');
    assert.equal(rows.length, 0);
  } finally { await rm(dir, { recursive: true, force: true }); await rm(dataDir, { recursive: true, force: true }); }
});

test('importScenario imports tables with non-id primary keys', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'src-imp2-'));
  const dataDir = await mkdtemp(join(tmpdir(), 'src-imp2d-'));
  try {
    await writeSource(dir);
    const def: any = { objects: [{ name: 'customer', properties: [{ name: 'customer_name', type: 'text', required: true }, { name: 'country_code', type: 'text', required: false }] }, { name: 'inquiry', properties: [{ name: 'customer_id', type: 'reference', required: true, refType: 'customer' }, { name: 'quantity', type: 'number', required: true }] }], links: [], actions: [] };
    const roles: any = [{ name: 'sales', objectGrants: { customer: {}, inquiry: {} }, actionGrants: [] }];
    const svc = new OntologyService({ dataDir: dataDir, roles });
    await svc.saveOntology(def);
    const r = await svc.importScenario(dir, [{ file: 'customer.csv', objectType: 'customer', idColumn: 'customer_id' }, { file: 'inquiry.csv', objectType: 'inquiry', idColumn: 'inquiry_id' }]);
    assert.equal(r.outcome, 'loaded', JSON.stringify(r.errors));
    assert.equal(r.errors.length, 0);
    const rows = await svc.query('customer', {}, 'sales');
    assert.equal(rows.length, 2);
  } finally { await rm(dir, { recursive: true, force: true }); await rm(dataDir, { recursive: true, force: true }); }
});