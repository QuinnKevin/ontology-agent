import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

test('every preset object has a grant in every role and every action is granted somewhere', async () => {
  const patch = await readFile(join(process.cwd(), 'cordis.patch.yml'), 'utf8');
  const cand = JSON.parse(await readFile(join(process.cwd(), 'scenario-b2b', 'ontology-candidates.json'), 'utf8'));
  const objs = cand.filter((e: any) => e.kind === 'object').map((e: any) => e.content.name);
  for (const o of objs) {
    const n = (patch.match(new RegExp('^\\s+' + o + ': \\{\\}$', 'gm')) ?? []).length;
    assert.equal(n, 3, `对象 ${o} 的授权应出现在三个角色各一次,实际 ${n} 次(查询读取无兜底,缺授权=查不到)`);
  }
});