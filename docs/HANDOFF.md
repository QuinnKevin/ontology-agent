# HANDOFF — 真实环境 M1 已完成，下一步 M2

> 写给新对话的接手者。先读这一份，再读下面的链接即可接着干。
> 更新：2026-12-27。当前分支 `main`；M1 代码最终提交 `ec71122`；本文件所在提交见 `git log`（本地 main 与 GitHub main 同一哈希）。
> 上一个目标已 marked complete；新对话请直接开始「下一步」一节的事，不要重做 M1。

## 1. 状态一览

| 项 | 状态 |
| --- | --- |
| 方向 | 展示版已停止；按真实企业环境完善。见 [PRD-003 差距清单](./PRD-003.md) |
| 架构 | 独立 Web 服务 + DSH 运行时（M4 才接）+ SQLite；见 [ARCH-WEB.md](./ARCH-WEB.md) |
| 已完成 | **M1：身份 / 角色 / CASL 权限 / SQLite 本体库 / 数据 API / 最小 Web 界面**（详见下） |
| 未做 | M2 候选/审批/审计；M3 CSV 导入；M4 DSH 对话 + MCP 工具；M5 部署/备份 |
| 测试 | server 35/35、tsc 通过、web build 通过、Playwright 4/4（最近一次 2026-12-26 深夜） |
| 旧版本 | **tag `v0.1-demo-prototype` = `af6331c`**（展示版原型最后状态）；**tag `pre-m1` = `2445b87`**（M1 合并前的 main）。同名分支 `archive/v0.1-demo-prototype`、`archive/pre-m1` 也在。 |
| 分支 | `main` = M1；`feat/real-env-m1` 也指向 `ec71122`（M1 最终提交）。 |

> 注：2026-12-27 的推送因 github.com 直连被阻断，改走 GitHub API；GitHub 重写了提交的时间／尾换行，commit SHA 与最初本地不同（同 tree、同消息）。已把本地 main 对齐为 GitHub 的提交哈希（`edb7568` → M1 最终 `ec71122`）。

**旧版本怎么找回**：`git checkout v0.1-demo-prototype` 或 `git checkout pre-m1`；GitHub 的 Tags 页面也能按 tag 下载 ZIP。要回到 M1：`git checkout main`。

## 2. 先读哪些文件（按顺序）

1. 这份 `HANDOFF.md`。
2. [PRD-003](./PRD-003.md)：真实环境差距清单与第一轮试点范围（G1–G13，试点 5 步）。
3. [ARCH-WEB.md](./ARCH-WEB.md)：路线 v2（DSH SDK + MCP + SQLite；不钉 DSH 版本；权限复用结论）+ 第 9 节 M1 代码位置。
4. [M1 实施计划](./superpowers/plans/2026-12-26-real-env-m1-foundation.md) 与其执行账本 `.superpowers/sdd/2026-12-26-real-env-m1-foundation/progress.md`（含全部裁定、review 修复）。
5. [RUNBOOK-REAL-ENV.md](./RUNBOOK-REAL-ENV.md)：怎么跑、账号、curl 验收。
6. [SPIKE-DSH-SDK.md](./SPIKE-DSH-SDK.md)、[REUSE-EVALUATION.md](./REUSE-EVALUATION.md)（M4 前不需重读，需要时看）。

## 3. M1 已交付的内容

- **`apps/server`**（Fastify 5 + better-sqlite3 + Drizzle + better-auth 1.7 + CASL 7 + Zod）：
  - 登录（better-auth，邮箱+密码、cookie 会话）、`GET /api/me`；
  - 角色：`sales` / `manager` / `finance` / `admin`；`GET /api/admin/users`、`PUT /api/admin/users/:id/role`（仅 admin；不能改自己）；
  - 权限：`app_object_grants`（`row_filter` JSON、`visible_props` JSON）+ `app_action_grants`；CASL 判定；行级过滤在 SQL 中（`json_extract` 参数化），用户 filter 只能 AND，不能放宽；
  - `GET /api/ontology`（只返回被授权对象、剔除不可见属性）；`GET /api/data/:objectType?limit=&offset=&filter=`（返回 `{objectType,total,rows:[{id,props,version}]}`）；
  - 静态托管 `apps/web/dist`（`@fastify/static`，`webDist` 存在时）；API 路由优先；
  - 启动入口 `apps/server/src/server.ts`，启动时自动 migrate；`seed:dev` 写入 4 角色 / 2 账号 / mini 本体 / 7 行样例 / sales 的 grant。
- **`apps/web`**（React 19 + Vite 8 + 纯 CSS）：登录 → 本体对象列表 → 数据表；空态；admin 用户列表。没有路由库/状态库/Tailwind/shadcn（M1 最小化，见「裁定」）。
- **测试**：`apps/server/test` 9 个文件 35 条；`apps/web/tests/smoke.spec.ts` 4 条 Playwright（未登录、sales、admin、无角色空态）。
- **文档**：RUNBOOK-REAL-ENV.md、ARCH-WEB 第 9 节代码位置、README 状态已更新。

## 4. 怎么跑 & 怎么验

```powershell
# 在 ontology-agent/ 根目录
pnpm install
Copy-Item apps/server/.env.example apps/server/.env   # 改 BETTER_AUTH_SECRET（≥32 字符）
pnpm -C apps/server seed:dev
pnpm -C apps/server dev        # 3001
pnpm -C apps/web dev           # 5173（Vite 代理 /api → 3001）
```

账号：`admin@local.test`、`sales@local.test`；密码默认 `dev-password-123`（`SEED_DEV_PASSWORD`）。原本想用 `admin@local`，但 better-auth 1.7 的邮箱校验拒绝单段域名 → 统一 `.local.test`（已记裁定）。

验证命令：
```powershell
pnpm -C apps/server test      # 35 pass
pnpm -C apps/server typecheck
pnpm -C apps/web build        # 构建 dist（server 会自动托管 3001 的 /）
pnpm -C apps/web test         # Playwright 4 pass；会自动 seed data/e2e.sqlite 并起 3001+5173
```
Playwright 要 3001/5173 空闲；本机 Chrome。dev 的 `.env` 与 `apps/server/data/` 都在 gitignore。

## 5. 关键口径与裁定（不要再翻案）

- **不能放宽**：用户 filter 只能与 grant 的行条件 AND；**filter 只允许引用自己可见的字段**（隐藏/未知字段 → 400；防 filter+total 侧信道）。
- **不泄露存在性**：`GET /api/data/:type` 对「未授权」与「不存在」统一 **403**（先鉴权再查对象）；未知对象只在内部返回 404（目前到不了）。
- **默认拒绝**：无角色 / 无 grant 什么都看不到；`visibleProps: []` 等于无对象访问（CASL 空 fields 不合法，直接不给 read rule）；坏 JSON/shape 的 grant 被忽略；`rowCondition()` 无 read rule 会抛错，调用前必须 `ability.can`。
- **不能改自己角色**；非 admin 调管理接口 403；新用户无角色。
- **Drizzle migration** 目前是 `CREATE TABLE IF NOT EXISTS` 幂等建表，还没版本号（M2 需补）。
- **M1 有意没做**：Tailwind/shadcn（用的是手写 CSS）、grant 管理 UI/接口（seed/SQL 写入）、单条实例接口、候选/审批/审计、导入、DSH 对话、部署/备份。
- **旧的 DSH spike**：`D:\dsh\diaoyan\spike-dsh-sdk`（不在仓库，含临时凭据副本——不要提交或外传）。已验证：SDK 会话/事件流/自定义预设/MCP v2/SQLite 会话持久化与 resume。**M4 再做**，本轮不碰。
- Review：fresh-context 评审提 C1（hidden field filter oracle）+ I1–I4，已全部在 `ec71122` 修复；review 结果与 minor 台账在 progress.md。**当前无未修的 Critical/Important**。

## 6. 下一步：M2（推荐从这里开始）

> 不要重做 M1，也不要直接跳 M4。先写 M2 的新计划（writing-plans）再执行。

**M2 范围（按 PRD-003 / M1 计划「衔接」）**：
1. **候选队列与提交**：`candidates` 表/状态机（pending→approved→executing→succeeded/failed/rejected/expired）；提交含 evidence（至少一条，且引用可核验）、reasoning、params、level、submitter 用户、source key；去重；由登录用户/agent 提交。
2. **审批**：按当前用户的角色（actionGrants / approvalRoles）判断；不能自批（提交人与审批人同一人拒绝）；批准/驳回（驳回必填原因）；审计。
3. **复验 + 事务 + 并发**：批准时在最新数据上重跑 checks/状态闸门/前置条件/值域；复验失败 → 不批、候选保持待确认并列出差异；**执行 + 候选状态 + 审计同一事务**；`app_instances.version` 乐观锁；幂等键；执行失败不自动重试，终态 failed；`executing` 卡死可恢复。
4. **过期**：TTL（默认 24h）到期转 expired（「无人可问」）；读队列/快照时先结算。
5. **审计**：提案/决策/执行三层记录，按对象/操作人/时间查询，**按当前用户可见性过滤**；失败也留痕；**不能随清空数据删除**。
6. **本体版本/发布**：把当前 ontology 存成版本；需要时再做发布/回滚（可与 M2 一起或单独 plan 拆分）。
7. **本体约束落到执行**：动作 params 必填/类型、allowedValues、引用存在性等（PRD-003 G6）。

**M2 的验收大纲（升级自 PRD-003 G5/G6/G7/G4）**：提交→审批→执行→审计全链路；越权/自批/重复/过期/并发/复验失败各有测试；服务端 API 与（M4 的）MCP 工具共用同一套权限与业务服务。

**之后**：M3 CSV 快照导入（批次/逐行报告/upsert/来源）；M4 DSH SDK 适配层 + MCP v2 工具 + 对话 UI + 兼容冒烟（spike 已过，别重做）；M5 部署/备份/健康检查。这些在 M1 计划末尾与 PRD-003 有列表。

## 7. 仍缺的外部输入（不阻塞 M2）

- 第一家试点公司、一条真实业务流程、一个真实数据源（PRD-003 需业务侧提供）。
- 独立服务的 DeepSeek API Key（M4 之前要）。
- 试点部署主机/域名（M5）。

## 8. 新对话开场建议（可直接粘）

> 读 D:\dsh\diaoyan\ontology-agent\docs\HANDOFF.md，按它继续。先做 M2 的实施计划（writing-plans），然后执行。当前 main = M1 完成态，旧版 v0.1-demo-prototype / pre-m1 已打 tag。
