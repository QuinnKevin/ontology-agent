import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { previewSource } from '../src/scenario-loader.js';

test('previewSource parses single-line CREATE TABLE with all columns', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pv1-'));
  try {
    await mkdir(join(dir, 'data'), { recursive: true });
    await writeFile(join(dir, '01-schema.sql'), 'CREATE TABLE dim_country (country_code TEXT PRIMARY KEY, name_cn TEXT NOT NULL, name_en TEXT NOT NULL);\n');
    await writeFile(join(dir, 'data', 'dim_country.csv'), 'country_code,name_cn,name_en\nUS,美国,United States\n');
    const r = await previewSource(dir);
    const cols = r[0].columns.map((c: any) => c.name);
    assert.deepEqual(cols, ['country_code', 'name_cn', 'name_en'], JSON.stringify(cols));
  } finally { await rm(dir, { recursive: true, force: true }); }
});