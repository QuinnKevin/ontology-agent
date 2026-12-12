import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStorage } from '../src/storage.ts';
import { importCsv } from '../src/import.ts';
import type { OntologyDef } from '../src/model.ts';

const def: OntologyDef = { objects: [{ name: 'kefu', properties: [{ name: 'name', type: 'text', required: true }, { name: 'country', type: 'text', required: false }, { name: 'limit', type: 'money', required: false }] }], links: [], actions: [] };
const seed = async () => { const dir = await mkdtemp(join(tmpdir(), 'core-import-')); return { dir, s: await openStorage(dir) }; };

test('valid rows import with count', async () => {
  const { dir, s } = await seed();
  try {
    const csv = 'id,name,country\nC-1,ACME,US\nC-2,Beta,DE\nC-3,Gamma,CN\n';
    const r = await importCsv(csv, { name: 'name', country: 'country' }, s, 'kefu', def);
    assert.equal(r.imported, 3);
    assert.deepEqual(r.errors, []);
    const rows = []; for await (const x of s.scan('kefu')) rows.push(x);
    assert.equal(rows.length, 3);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('bad row reported with line number, good rows still imported', async () => {
  const { dir, s } = await seed();
  try {
    const csv = 'id,name,limit\nC-1,ACME,100.00\nC-2,Beta,abc\n';
    const r = await importCsv(csv, { name: 'name', limit: 'limit' }, s, 'kefu', def);
    assert.equal(r.imported, 1);
    assert.equal(r.errors.length, 1);
    assert.equal(r.errors[0].line, 3);
    assert.ok(r.errors[0].reason.includes('money'));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('duplicate id skipped with report', async () => {
  const { dir, s } = await seed();
  try {
    const csv = 'id,name\nC-1,ACME\nC-1,OTHER\n';
    const r = await importCsv(csv, { name: 'name' }, s, 'kefu', def);
    assert.equal(r.imported, 1);
    assert.equal(r.skipped.length, 1);
    assert.equal(r.skipped[0].line, 3);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('quoted field with comma parses as one value', async () => {
  const { dir, s } = await seed();
  try {
    const csv = 'id,name\nC-1,"ACME, Inc."\n';
    const r = await importCsv(csv, { name: 'name' }, s, 'kefu', def);
    assert.equal(r.imported, 1);
    const rows = []; for await (const x of s.scan('kefu')) rows.push(x);
    assert.equal(rows[0].props.name, 'ACME, Inc.');
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test('negative money is accepted', async () => {
  const { dir, s } = await seed();
  try {
    const r = await importCsv('id,name,limit\nC-1,ACME,-50.00\n', { name: 'name', limit: 'limit' }, s, 'kefu', def);
    assert.equal(r.imported, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('required prop missing is an error', async () => {
  const { dir, s } = await seed();
  try {
    const r = await importCsv('id,name\nC-1,\n', { name: 'name' }, s, 'kefu', def);
    assert.equal(r.errors.length, 1);
    assert.ok(r.errors[0].reason.includes('required'));
  } finally { await rm(dir, { recursive: true, force: true }); }
});