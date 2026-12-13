import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';
import { readDomainGuide } from '../src/scenario-loader.js';
import { formatPreview } from '../src/business-format.js';

test('readDomainGuide returns scenario domain note when present', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dg-'));
  try {
    await writeFile(join(dir, 'domain-guide.md'), '# 领域说明\n业务环节:询盘 → 报价 → 订单 → 结算。\n一致性校验:订单金额等于报价金额。\n');
    const note = await readDomainGuide(dir);
    assert.ok(note.includes('询盘'));
    assert.ok(note.includes('订单金额等于报价金额'));
    // 缺失时为空串
    assert.equal(await readDomainGuide(join(dir, 'nope')), '');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('previewScenario carries domain note and formatPreview renders it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pv-'));
  const dataDir = await mkdtemp(join(tmpdir(), 'pv-d-'));
  try {
    await mkdir(join(dir, 'data'), { recursive: true });
    await writeFile(join(dir, '01-schema.sql'), 'CREATE TABLE customer (\n customer_id TEXT PRIMARY KEY,\n customer_name TEXT NOT NULL\n);\n');
    await writeFile(join(dir, 'data', 'customer.csv'), 'customer_id,customer_name\nC-1,ACME Inc.\n');
    await writeFile(join(dir, 'domain-guide.md'), '# 领域说明\n业务环节:询盘 → 报价 → 订单 → 结算。\n');
    const svc = new OntologyService({ dataDir: dataDir, roles: [] });
    const r = await svc.previewScenario(dir);
    assert.ok(r.tables.length === 1);
    assert.ok(r.domainNote.includes('询盘'));
    const text = formatPreview({ tables: r.tables, domainNote: r.domainNote });
    assert.ok(text.includes('领域说明'));
    assert.ok(text.includes('询盘'));
  } finally { await rm(dir, { recursive: true, force: true }); await rm(dataDir, { recursive: true, force: true }); }
});