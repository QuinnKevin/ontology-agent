import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('client entry registers sidebar and main slots', async () => {
  const c = await readFile(new URL('../client.js', import.meta.url), 'utf8');
  assert.ok(c.includes("__ModuleLoader__.load"), '缺少模块加载器调用');
  assert.ok(c.includes("'sidebar.panellist'"), '缺少侧边栏入口');
  assert.ok(c.includes("'main'"), '缺少主视图注册');
  assert.ok(c.includes("id: '@agent-platform/plugin'"), '缺少插件 id');
});