import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';
import { notifySubmitter, buildNotifyMessage, applyApproval, createNotifyCoalescer } from '../src/tool-handlers.js';
// @ts-expect-error index.js(宿主入口)没有随包声明文件,测试直接按运行时契约使用。
import { apply } from '../index.js';
import type { OntologyDef, RoleDef } from '@agent-platform/core';

const B2B: OntologyDef = {
  objects: [{ name: 'kefu', properties: [{ name: 'name', type: 'text', required: true }, { name: 'owner', type: 'text', required: true }] }],
  links: [],
  actions: [{ name: 'create-quotation', objectType: 'kefu', params: [], checks: [], level: 'internal-write', functions: [] }],
};
const ROLES: RoleDef[] = [{ name: 'sales', objectGrants: { kefu: { rowFilter: { owner: 'A' } } }, actionGrants: ['create-quotation'] }];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

interface Delivery {
  kind: 'followup' | 'splice';
  message?: any;
  target?: string;
  start?: number;
  deleteCount?: number;
  inserted?: any[];
}
function recordingAgents(deliveries: Delivery[], seen: string[], allowSids: string[] = ['session-A', 'session-B', 'session-C']) {
  return {
    get: (sid: string) => {
      seen.push(sid);
      if (!allowSids.includes(sid)) return undefined;
      return {
        followup: (msg: any) => { deliveries.push({ kind: 'followup', message: msg }); },
        inbox: {
          splice: (target: string, start: number, deleteCount: number, inserted: any[]) => {
            deliveries.push({ kind: 'splice', target, start, deleteCount, inserted });
            return [];
          },
        },
      };
    },
  };
}

function makeHarness(agents: { get: (sid: string) => unknown }, dataDir: string) {
  const tools: any[] = [];
  const routes: any[] = [];
  const ctx: any = {
    agents,
    tools: { register: (t: any) => { tools.push(t); return () => {}; } },
    approval: { request: async () => 'allowed-once' },
    provide: () => () => {},
    on: () => () => {},
    inject: (deps: string[], cb: any) => {
      if (Array.isArray(deps) && deps.includes('connection')) {
        cb({
          connection: { fetch: { register: (route: any) => { routes.push(route); return () => {}; } } },
          effect: (fn: any) => { fn(); return () => {}; },
        });
      }
      return () => {};
    },
  };
  const dispose = apply(ctx, { dataDir, roles: ROLES, role: 'sales' });
  return { tools, routes, dispose };
}

function post(url: string, body: unknown) {
  return new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('submitCandidate records submitterSession and persists it (legacy rows tolerated)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'nsub-'));
  try {
    const svc = new OntologyService({ dataDir: dir, roles: ROLES });
    await svc.saveOntology(B2B);
    const id = await svc.propose({ action: 'create-quotation', params: {}, evidence: [{ ref: 'kefu:C-1' }], reasoning: 't', submitterSession: 'session-A' });
    const [c] = await svc.listCandidates();
    assert.equal(c.submitterSession, 'session-A');
    // 持久化:candidates.jsonl 里带 submitterSession,重开服务仍能读到。
    const raw = await readFile(join(dir, 'candidates.jsonl'), 'utf8');
    assert.match(raw, /submitterSession/);
    const svc2 = new OntologyService({ dataDir: dir, roles: ROLES });
    const [c2] = await svc2.listCandidates();
    assert.equal(c2.submitterSession, 'session-A');
    // 存量/未带会话的提交:无此字段,读取按 undefined 容错,且不写进文件。
    const id2 = await svc2.propose({ action: 'create-quotation', params: { name: 'x' }, evidence: [{ ref: 'kefu:C-1' }], reasoning: 't' });
    const legacy = (await svc2.listCandidates()).find(x => x.id === id2);
    assert.equal(legacy?.submitterSession, undefined);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('proposeDefinitions records submitterSession on every proposal entry', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ndef-'));
  try {
    const svc = new OntologyService({ dataDir: dir, roles: ROLES });
    await svc.saveOntology(B2B);
    svc.switchMode('admin');
    await svc.proposeDefinitions([
      { id: 'd1', kind: 'object', content: { name: 'supplier', properties: [] }, evidence: 'e1' },
      { id: 'd2', kind: 'object', content: { name: 'warehouse', properties: [] }, evidence: 'e2' },
    ], 'session-B');
    const defs = await svc.listDefinitionProposals();
    assert.equal(defs.length, 2);
    assert.equal(defs[0].submitterSession, 'session-B');
    assert.equal(defs[1].submitterSession, 'session-B');
    // 未带会话的提交按 undefined 容错。
    const svc2 = new OntologyService({ dataDir: dir, roles: ROLES });
    svc2.switchMode('admin');
    await svc2.proposeDefinitions([{ id: 'd3', kind: 'object', content: { name: 'carrier', properties: [] }, evidence: 'e3' }]);
    const defs2 = await svc2.listDefinitionProposals();
    assert.equal(defs2.find(d => d.id === 'd3')?.submitterSession, undefined);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('buildNotifyMessage produces a minimal valid user message', () => {
  const m = buildNotifyMessage('审批结果通知');
  assert.equal(typeof m.id, 'string');
  assert.ok(m.id.length > 0);
  assert.equal(m.role, 'user');
  assert.deepEqual(m.source, { kind: 'user' });
  assert.deepEqual(m.content, [{ type: 'text', text: '审批结果通知' }]);
});

test('notifySubmitter follows up with one user message and guards same-session', () => {
  const deliveries: Delivery[] = [];
  const seen: string[] = [];
  const agents = recordingAgents(deliveries, seen);
  // 正常投递:优先 agent.followup(投递并立刻唤醒起新轮)。
  assert.equal(notifySubmitter(agents.get, 'session-A', '你提交的候选已通过', undefined), true);
  assert.equal(deliveries.length, 1);
  assert.equal(deliveries[0].kind, 'followup');
  const msg = deliveries[0].message;
  assert.equal(msg.role, 'user');
  assert.equal(typeof msg.id, 'string');
  assert.ok(msg.id.length > 0);
  assert.deepEqual(msg.content, [{ type: 'text', text: '你提交的候选已通过' }]);
  // 同会话保护:提交方 == 审批方时跳过。
  assert.equal(notifySubmitter(agents.get, 'session-A', 'x', 'session-A'), false);
  assert.equal(deliveries.length, 1);
  // 会话不存在/未命中时忽略。
  assert.equal(notifySubmitter(agents.get, 'missing', 'x', undefined), false);
  assert.equal(deliveries.length, 1);
});

test('notifySubmitter falls back to inbox.splice when followup is absent', () => {
  const splices: any[] = [];
  const agent = { inbox: { splice: (target: string, start: number, deleteCount: number, inserted: any[]) => { splices.push({ target, start, deleteCount, inserted }); return []; } } };
  assert.equal(notifySubmitter(() => agent, 'session-A', '回退投递', undefined), true);
  assert.equal(splices.length, 1);
  assert.equal(splices[0].target, 'next-turn');
  assert.equal(splices[0].start, 0);
  assert.equal(splices[0].deleteCount, 0);
  assert.equal(splices[0].inserted[0].content[0].text, '回退投递');
});

test('notifySubmitter never throws on bad shapes or broken lookups', () => {
  assert.equal(notifySubmitter(() => undefined, 'session-A', 'x', undefined), false);
  assert.equal(notifySubmitter(() => ({}), 'session-A', 'x', undefined), false);
  assert.equal(notifySubmitter(() => ({ inbox: {} }), 'session-A', 'x', undefined), false);
  assert.equal(notifySubmitter(() => ({ followup: () => { throw new Error('boom'); } }), 'session-A', 'x', undefined), false);
  assert.equal(notifySubmitter(() => ({ inbox: { splice: () => { throw new Error('boom'); } } }), 'session-A', 'x', undefined), false);
  assert.equal(notifySubmitter(() => { throw new Error('lookup boom'); }, 'session-A', 'x', undefined), false);
  assert.equal(notifySubmitter(() => undefined, '', 'x', undefined), false);
  assert.equal(notifySubmitter(() => undefined, 'session-A', '', undefined), false);
  assert.equal(notifySubmitter('not-a-function' as unknown as (sessionId: string) => unknown, 'session-A', 'x', undefined), false);
});

test('applyApproval notifies the submitter after allowed-once and rejected', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'napp-'));
  try {
    const svc = new OntologyService({ dataDir: dir, roles: ROLES });
    await svc.saveOntology(B2B);
    const msgs: [string | undefined, string][] = [];
    const id = await svc.propose({ action: 'create-quotation', params: {}, evidence: [{ ref: 'kefu:C-1' }], reasoning: 't', submitterSession: 'session-C' });
    await applyApproval(svc, id, 'sales', 'allowed-once', undefined, (sid, text) => msgs.push([sid, text]));
    assert.equal(msgs.length, 1);
    assert.equal(msgs[0][0], 'session-C');
    assert.match(msgs[0][1], /候选 .* 已被批准/);
    const id2 = await svc.propose({ action: 'create-quotation', params: { name: 'x' }, evidence: [{ ref: 'kefu:C-1' }], reasoning: 't', submitterSession: 'session-C' });
    await applyApproval(svc, id2, 'sales', 'rejected', '金额不对', (sid, text) => msgs.push([sid, text]));
    assert.equal(msgs.length, 2);
    assert.match(msgs[1][1], /已被驳回:金额不对/);
    // 未传 notify 或状态未变时:不影响主流程。
    const id3 = await svc.propose({ action: 'create-quotation', params: { name: 'y' }, evidence: [{ ref: 'kefu:C-1' }], reasoning: 't' });
    const r = await applyApproval(svc, id3, 'sales', 'unavailable');
    assert.equal(r.status, 'pending');
    assert.equal(msgs.length, 2);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('createNotifyCoalescer merges multiple queues in one window into one send', async () => {
  const sends: [string, string][] = [];
  const c = createNotifyCoalescer((sid, text) => sends.push([sid, text]), 5);
  try {
    c.queue('session-A', '候选 X 已批准');
    c.queue('session-A', '候选 Y 已被驳回:原因');
    c.queue('session-A', '2 条定义候选已批准生效');
    await sleep(60);
    assert.equal(sends.length, 1);
    assert.equal(sends[0][0], 'session-A');
    assert.equal(sends[0][1], '- 候选 X 已批准\n- 候选 Y 已被驳回:原因\n- 2 条定义候选已批准生效');
  } finally { c.dispose(); }
});

test('createNotifyCoalescer sends again after the window ends (new window per batch)', async () => {
  const sends: [string, string][] = [];
  const c = createNotifyCoalescer((sid, text) => sends.push([sid, text]), 5);
  try {
    c.queue('session-A', '第一批:候选已批准');
    await sleep(60);
    c.queue('session-A', '第二批:定义已生效');
    await sleep(60);
    assert.equal(sends.length, 2);
    assert.equal(sends[0][1], '- 第一批:候选已批准');
    assert.equal(sends[1][1], '- 第二批:定义已生效');
  } finally { c.dispose(); }
});

test('createNotifyCoalescer restarts the timer on each queue (sliding window)', async () => {
  const sends: [string, string][] = [];
  const c = createNotifyCoalescer((sid, text) => sends.push([sid, text]), 20);
  try {
    c.queue('session-A', '第一条');
    await sleep(8);
    c.queue('session-A', '第二条');
    await sleep(60);
    assert.equal(sends.length, 1);
    assert.equal(sends[0][1], '- 第一条\n- 第二条');
  } finally { c.dispose(); }
});

test('createNotifyCoalescer keeps different sessions independent', async () => {
  const sends: [string, string][] = [];
  const c = createNotifyCoalescer((sid, text) => sends.push([sid, text]), 5);
  try {
    c.queue('session-A', 'A 的通知');
    c.queue('session-B', 'B 的通知');
    c.queue('session-B', 'B 的另一条');
    await sleep(60);
    assert.equal(sends.length, 2);
    const a = sends.find(([sid]) => sid === 'session-A');
    const b = sends.find(([sid]) => sid === 'session-B');
    assert.equal(a?.[1], '- A 的通知');
    assert.equal(b?.[1], '- B 的通知\n- B 的另一条');
  } finally { c.dispose(); }
});

test('createNotifyCoalescer dispose clears timers and drops pending without sending', async () => {
  const sends: [string, string][] = [];
  const c = createNotifyCoalescer((sid, text) => sends.push([sid, text]), 5);
  c.queue('session-A', '不应发送');
  c.dispose();
  c.queue('session-A', '已销毁,不再入队');
  await sleep(60);
  assert.equal(sends.length, 0);
});

test('review-candidate route coalesces notifications into one followup per window', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const dir = await mkdtemp(join(tmpdir(), 'nroute-'));
  try {
    const seedSvc = new OntologyService({ dataDir: dir, roles: ROLES });
    await seedSvc.saveOntology(B2B);
    const deliveries: Delivery[] = [];
    const seen: string[] = [];
    const { tools, routes, dispose } = makeHarness(recordingAgents(deliveries, seen), dir);
    try {
      const submitTool = tools.find((x: any) => x.name === 'ontology_submit_candidate');
      const reviewRoute = routes.find((r: any) => r.path === '/api/agent-platform/review-candidate');
      assert.ok(submitTool && reviewRoute);
      const url = 'http://localhost/api/agent-platform/review-candidate';
      // 窗口内:批准一条 + 驳回一条 + 一条存量无会话 → 到点只发一条 followup(两行)。
      const sub = await submitTool.execute({ action: 'create-quotation', params: { name: 'Q1' }, evidence: [{ ref: 'kefu:C-1' }], reasoning: '报价' }, { agent: { id: 'session-A' } });
      const res = await reviewRoute.fetch(post(url, { candidate_id: sub.candidate_id, decision: 'approve' }));
      assert.equal((await res.json()).ok, true);
      const sub2 = await submitTool.execute({ action: 'create-quotation', params: { name: 'Q2' }, evidence: [{ ref: 'kefu:C-1' }], reasoning: '报价2' }, { agent: { id: 'session-A' } });
      const res2 = await reviewRoute.fetch(post(url, { candidate_id: sub2.candidate_id, decision: 'reject', reason: '价格不对' }));
      assert.equal((await res2.json()).ok, true);
      const sub3 = await submitTool.execute({ action: 'create-quotation', params: { name: 'Q3' }, evidence: [{ ref: 'kefu:C-1' }], reasoning: '报价3' }, {});
      const res3 = await reviewRoute.fetch(post(url, { candidate_id: sub3.candidate_id, decision: 'reject', reason: '作废' }));
      assert.equal((await res3.json()).ok, true);
      await t.mock.timers.tick(20_001);
      assert.equal(deliveries.length, 1);
      assert.equal(deliveries[0].kind, 'followup');
      const text = deliveries[0].message.content[0].text;
      assert.match(text, /^- 你在本体工作台提交的候选 .* 已被批准并执行/m);
      assert.match(text, /^- 你在本体工作台提交的候选 .* 已被驳回:价格不对/m);
      assert.ok(!text.includes('作废'), '存量无提交方会话的候选不应入队');
      assert.ok(seen.includes('session-A'));
      // 窗口结束后新的审批再发一条。
      const sub4 = await submitTool.execute({ action: 'create-quotation', params: { name: 'Q4' }, evidence: [{ ref: 'kefu:C-1' }], reasoning: '报价4' }, { agent: { id: 'session-A' } });
      await reviewRoute.fetch(post(url, { candidate_id: sub4.candidate_id, decision: 'approve' }));
      await t.mock.timers.tick(20_001);
      assert.equal(deliveries.length, 2);
      assert.match(deliveries[1].message.content[0].text, /已被批准并执行/);
    } finally { dispose(); }
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('review-definitions route batches per session then coalesces per window', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const dir = await mkdtemp(join(tmpdir(), 'ndefroute-'));
  try {
    const seedSvc = new OntologyService({ dataDir: dir, roles: ROLES });
    await seedSvc.saveOntology(B2B);
    const deliveries: Delivery[] = [];
    const seen: string[] = [];
    const { tools, routes, dispose } = makeHarness(recordingAgents(deliveries, seen), dir);
    try {
      const modeRoute = routes.find((r: any) => r.path === '/api/agent-platform/switch-mode');
      const proposeTool = tools.find((x: any) => x.name === 'ontology_propose_definition');
      const reviewDefs = routes.find((r: any) => r.path === '/api/agent-platform/review-definitions');
      assert.ok(modeRoute && proposeTool && reviewDefs);
      await modeRoute.fetch(post('http://localhost/api/agent-platform/switch-mode', { mode: 'admin' }));
      // 同一会话(session-B)提交 d1、d2;另一会话(session-C)提交 d3。
      await proposeTool.execute({
        entries: [
          { id: 'd1', kind: 'object', content: { name: 'supplier', properties: [] }, evidence: 'e1' },
          { id: 'd2', kind: 'object', content: { name: 'warehouse', properties: [] }, evidence: 'e2' },
        ],
      }, { agent: { id: 'session-B' } });
      await proposeTool.execute({
        entries: [{ id: 'd3', kind: 'object', content: { name: 'carrier', properties: [] }, evidence: 'e3' }],
      }, { agent: { id: 'session-C' } });
      const res = await reviewDefs.fetch(post('http://localhost/api/agent-platform/review-definitions', {
        decisions: [
          { id: 'd1', decision: 'accept' },
          { id: 'd2', decision: 'reject', reason: '暂不需要' },
          { id: 'd3', decision: 'reject', reason: '不需要' },
        ],
      }));
      const body = await res.json();
      assert.equal(body.ok, true);
      assert.deepEqual(body.errors, []);
      // 窗口到点:每个提交方会话各一条汇总 followup。
      await t.mock.timers.tick(20_001);
      assert.equal(deliveries.length, 2);
      assert.ok(deliveries.every(d => d.kind === 'followup'));
      const b = deliveries.find(d => d.message.content[0].text.includes('1 条定义候选已批准生效'));
      assert.ok(b, 'session-B summary should cover the accepted decision');
      assert.match(b.message.content[0].text, /^- 你在本体工作台提交的 /);
      assert.match(b.message.content[0].text, /1 条被驳回:d2\(暂不需要\)/);
      const c = deliveries.find(d => d.message.content[0].text.includes('d3'));
      assert.ok(c, 'session-C summary should cover the rejected decision');
      assert.match(c.message.content[0].text, /1 条被驳回:d3\(不需要\)/);
      assert.ok(seen.includes('session-B') && seen.includes('session-C'));
      // 整体失败(部分决定未生效)时不通知:再 tick 也无新增。
      const res2 = await reviewDefs.fetch(post('http://localhost/api/agent-platform/review-definitions', {
        decisions: [{ id: 'd9', decision: 'reject', reason: '无此条目' }],
      }));
      const body2 = await res2.json();
      assert.equal(body2.ok, true);
      assert.notEqual(body2.errors.length, 0);
      await t.mock.timers.tick(20_001);
      assert.equal(deliveries.length, 2);
    } finally { dispose(); }
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('routes stay healthy when the agents lookup misses or breaks', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const dir = await mkdtemp(join(tmpdir(), 'nmiss-'));
  try {
    const seedSvc = new OntologyService({ dataDir: dir, roles: ROLES });
    await seedSvc.saveOntology(B2B);
    const { tools, routes, dispose } = makeHarness({ get: () => undefined }, dir);
    try {
      const submitTool = tools.find((x: any) => x.name === 'ontology_submit_candidate');
      const reviewRoute = routes.find((r: any) => r.path === '/api/agent-platform/review-candidate');
      const sub = await submitTool.execute({ action: 'create-quotation', params: { name: 'Q9' }, evidence: [{ ref: 'kefu:C-1' }], reasoning: '报价' }, { agent: { id: 'session-A' } });
      const res = await reviewRoute.fetch(post('http://localhost/api/agent-platform/review-candidate', { candidate_id: sub.candidate_id, decision: 'approve' }));
      const body = await res.json();
      assert.equal(body.ok, true);
      assert.equal(body.status, 'succeeded');
      // 窗口到期时 agents 未命中也不影响路由本身。
      await t.mock.timers.tick(20_001);
    } finally { dispose(); }
  } finally { await rm(dir, { recursive: true, force: true }); }
});
