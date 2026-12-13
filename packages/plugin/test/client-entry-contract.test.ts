import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('client entry registers sidebar and main slots', async () => {
  const c = await readFile(new URL('../client.js', import.meta.url), 'utf8');
  assert.ok(c.includes("__ModuleLoader__.load"), '缺少模块加载器调用');
  assert.ok(c.includes("'@ontology-agent/plugin'"), '缺少模块 id');
  assert.ok(c.includes('api/agent-platform'), '缺少接口');
  assert.ok(c.includes('数据') && c.includes('待批定义'), '缺少数据与待批定义区块');
  assert.ok(c.includes('review-definitions'), '缺少定义审批接口');
  assert.ok(c.includes('reset-data') && c.includes('load-preset'), '缺少场景操作接口');
  assert.ok(c.includes('ontology-snapshot'), '缺少快照接口');
  assert.ok(c.includes('对象与属性') && c.includes('关系') && c.includes('动作'), '缺少三视图');
  assert.ok(c.includes('allowedValues'), '缺少值域展示');
  assert.ok(c.includes('agent-platform-workbench'), '缺少面板 id');
  assert.ok(c.includes('switch-role') && c.includes('switch-mode') && c.includes('review-candidate'), '缺少写接口');
  assert.ok(c.includes('待处理') && c.includes('我提交的') && c.includes('已过期') && c.includes('已处置'), '缺少四队列');
});