import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStorage, importCsv } from '@agent-platform/core';
import type { OntologyDef } from '@agent-platform/core';

const dataDir = fileURLToPath(new URL('../scenario-b2b/data/', import.meta.url));

const BASE_DEF: OntologyDef = {
  objects: [
    { name: 'customer', properties: [{ name: 'name', type: 'text', required: true }, { name: 'country', type: 'text', required: false }, { name: 'contact_email', type: 'text', required: false }, { name: 'owner', type: 'text', required: true }] },
    { name: 'contact', properties: [{ name: 'name', type: 'text', required: true }, { name: 'customer_id', type: 'reference', required: true, refType: 'customer' }, { name: 'email', type: 'text', required: false }] },
    { name: 'product', properties: [{ name: 'sku', type: 'text', required: true }, { name: 'name', type: 'text', required: true }, { name: 'unit_price', type: 'money', required: true }, { name: 'currency', type: 'text', required: false }] },
    { name: 'supplier', properties: [{ name: 'name', type: 'text', required: true }, { name: 'country', type: 'text', required: false }] },
    { name: 'inquiry', properties: [{ name: 'customer_id', type: 'reference', required: true, refType: 'customer' }, { name: 'product_id', type: 'reference', required: true, refType: 'product' }, { name: 'quantity', type: 'number', required: true }, { name: 'status', type: 'text', required: true }, { name: 'received_at', type: 'date', required: false }] },
  ],
  links: [],
  actions: [],
};

const BASE_FILES = [
  { file: 'customers.csv', type: 'customer' },
  { file: 'contacts.csv', type: 'contact' },
  { file: 'products.csv', type: 'product' },
  { file: 'suppliers.csv', type: 'supplier' },
  { file: 'inquiries.csv', type: 'inquiry' },
];

const importSample = async (s: any, type: string, csv: string, def: OntologyDef) => {
  const header = csv.slice(0, csv.indexOf('\n')).split(',').map((h: string) => h.trim());
  const mapping: Record<string, string> = {};
  for (const h of header) if (h && h !== 'id') mapping[h] = h;
  return importCsv(csv, mapping, s, type, def);
};

test('scenario base CSVs import with zero errors', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'scenario-import-'));
  try {
    const s = await openStorage(dir);
    for (const spec of BASE_FILES) {
      const csv = await readFile(join(dataDir, spec.file), 'utf8');
      const r = await importSample(s, spec.type, csv, BASE_DEF);
      assert.equal(r.errors.length, 0, spec.file + ': ' + JSON.stringify(r.errors));
      assert.ok(r.imported > 0, spec.file + ' 无导入行');
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('business document samples keep the demo field口径', async () => {
  const docDef: OntologyDef = {
    objects: [
      { name: 'order', properties: [{ name: 'customer_id', type: 'reference', required: true, refType: 'customer' }, { name: 'quotation_id', type: 'reference', required: false, refType: 'quotation' }, { name: 'amount', type: 'money', required: true }, { name: 'status', type: 'text', required: true }] },
      { name: 'order-line', properties: [{ name: 'order_id', type: 'reference', required: true, refType: 'order' }, { name: 'product_id', type: 'reference', required: true, refType: 'product' }, { name: 'quantity', type: 'number', required: true }, { name: 'unit_price', type: 'money', required: true }] },
      { name: 'purchase-order', properties: [{ name: 'supplier_id', type: 'reference', required: true, refType: 'supplier' }, { name: 'order_id', type: 'reference', required: true, refType: 'order' }, { name: 'amount', type: 'money', required: true }, { name: 'status', type: 'text', required: false }] },
      { name: 'packing-list', properties: [{ name: 'order_id', type: 'reference', required: true, refType: 'order' }, { name: 'quantity', type: 'number', required: true }] },
      { name: 'invoice', properties: [{ name: 'order_id', type: 'reference', required: true, refType: 'order' }, { name: 'amount', type: 'money', required: true }] },
      { name: 'payment', properties: [{ name: 'order_id', type: 'reference', required: true, refType: 'order' }, { name: 'amount', type: 'money', required: true }, { name: 'status', type: 'text', required: true }] },
    ],
    links: [],
    actions: [],
  };
  const dir = await mkdtemp(join(tmpdir(), 'scenario-docs-'));
  try {
    const s = await openStorage(dir);
    const samples: [string, string][] = [
      ['order', 'id,customer_id,quotation_id,amount,status\nSO-1,C-1,Q-1,800.00,已确认\n'],
      ['order-line', 'id,order_id,product_id,quantity,unit_price\nOL-1,SO-1,P-1,100,8.00\n'],
      ['purchase-order', 'id,supplier_id,order_id,amount,status\nPO-1,S-1,SO-1,600.00,已下单\n'],
      ['packing-list', 'id,order_id,quantity\nPL-1,SO-1,100\n'],
      ['invoice', 'id,order_id,amount\nINV-1,SO-1,800.00\n'],
      ['payment', 'id,order_id,amount,status\nPAY-1,SO-1,800.00,到账\n'],
    ];
    for (const [type, csv] of samples) {
      const r = await importSample(s, type, csv, docDef);
      assert.equal(r.errors.length, 0, type + ': ' + JSON.stringify(r.errors));
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
});