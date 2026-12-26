# 真实环境 M1：身份、权限与 SQLite 本体库 — 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (- [ ]) syntax for tracking.

**Goal:** 新服务能跑起来：真实账号登录、按角色看到被授权的本体与数据；所有业务数据在 SQLite；为后面的审批 / 数据接入 / DSH 对话提供地基。

**Architecture:** 新建 `apps/server`（Fastify 5 + Drizzle ORM + better-sqlite3 + better-auth + CASL）与 `apps/web`（React 19 + Vite）。服务端是唯一写入口；权限判定与行级过滤都在服务端；后续的候选/审批/审计与 DSH 适配另立计划。

**Tech Stack:** Node 24、TypeScript 7、pnpm、Fastify 5.12、better-sqlite3 13.2、Drizzle ORM 0.45、better-auth 1.7、CASL 7.1、React 19、Vite 8、Tailwind 4、Vitest 5、Playwright 1.66、Zod 4。

**Spec:** [PRD-003](../../../docs/PRD-003.md)（G1 / G4 / G7 的起步部分）、[ARCH-WEB](../../../docs/ARCH-WEB.md)、[REUSE-EVALUATION](../../../docs/REUSE-EVALUATION.md)、[SPIKE-DSH-SDK](../../../docs/SPIKE-DSH-SDK.md)。

## Global Constraints

- 单机、单进程写 `app.sqlite`；WAL、foreign_keys=ON、busy_timeout=5000ms。测试用 `:memory:` 或临时文件库。
- 所有查询、所有接口都从「已登录用户 → 角色 → 授权」判定；**默认拒绝**：没角色/没授权什么都看不到。
- 用户不能改自己的角色；无 admin 角色的人不能碰管理接口。
- 行级过滤只能收紧，不能放宽：用户传来的筛选条件必须与授权条件做 AND；不允许用查询参数覆盖 rowFilter。
- 原始 SQL 不拼用户输入；筛选用参数化（或 Drizzle 的占位绑定）。新增 grant 的行条件语法非法 → 400，不写库。
- 权限判定在服务端；前端隐藏按钮不是安全边界。
- 本计划不做的：候选、审批、审计、CSV 导入、DSH 对话、部署与备份（后续计划）。**不要**提前实现这些。
- 版本按 [REUSE-EVALUATION](../../../docs/REUSE-EVALUATION.md) 的选型；MCP v2 已实测通过（spike）；DSH 不钉版本。

## Review Focus

1. **越权查询**：带 `filter[owner]=别人` 或 `{$in:[...]}` 的查询不能读出授权范围外的行 —— 有专门测试。
2. **字段泄露**：被 visibleProps 隐藏的字段，在列表、单条、总数字段都不能出现。
3. **自己给自己提权**：用户不能改自己的角色；非 admin 调管理接口 403；未分配角色的新用户只能看到「无权限」。
4. **未授权对象**：没有 objectGrant 的对象：`GET /api/data/:type` 返回 403/404（不泄露存在性）；`GET /api/ontology` 不列出它。
5. **静态资源/构建与运行一致的路径**：开发（Vite proxy）与打包（Fastify 托管 dist）都指向同一套 `/api`；不允许硬编码服务器地址。

---

## File Structure（要创建的文件）

```
pnpm-workspace.yaml                      # apps/*（不纳入旧的 packages/*）
apps/server/package.json
apps/server/tsconfig.json
apps/server/vitest.config.ts
apps/server/src/config.ts                # env 读取与校验
apps/server/src/app.ts                   # buildApp({db, auth}) -> Fastify 实例（可 inject 测试）
apps/server/src/server.ts                # listen
apps/server/src/db/schema.ts             # Drizzle 表
apps/server/src/db/client.ts             # 打开 SQLite，设置 PRAGMA，create db
apps/server/src/db/migrate.ts            # 建表（幂等）
apps/server/src/db/seed-dev.ts           # 开发种子：角色 + 用户 + 样例本体/数据
apps/server/src/auth.ts                  # better-auth 实例
apps/server/src/auth/require-user.ts     # Fastify hook: 读 session -> req.user
apps/server/src/permissions/ability.ts   # 由 role grants 构 ability；allowed objects/fields；row condition
apps/server/src/permissions/row-filter.ts# 授权条件 + 用户筛选 -> SQL 谓词
apps/server/src/ontology/repository.ts   # 读当前本体版本
apps/server/src/routes/me.ts
apps/server/src/routes/ontology.ts
apps/server/src/routes/data.ts
apps/server/src/routes/admin-users.ts
apps/server/test/helpers.ts              # 造 app + 用户 + 登录 cookie
apps/server/test/fixtures/mini-ontology.json
apps/server/test/*.test.ts
apps/web/package.json
apps/web/vite.config.ts
apps/web/index.html
apps/web/src/main.tsx
apps/web/src/api.ts
apps/web/src/App.tsx
apps/web/src/pages/LoginPage.tsx
apps/web/src/pages/OntologyPage.tsx
apps/web/src/pages/DataPage.tsx
apps/web/tests/smoke.spec.ts             # Playwright
```

## Task 1: 工作区与 Fastify 健康检查

**Files:**
- Create: `pnpm-workspace.yaml`（only `apps/*`）、`apps/server/package.json`、`tsconfig.json`、`vitest.config.ts`、`src/app.ts`、`src/server.ts`、`src/config.ts`
- Test: `apps/server/test/health.test.ts`

**Interfaces:**
- Produces: `buildApp(opts?: { db?: AppDb; auth?: AuthLike }): FastifyInstance`；`startServer()`。

- [ ] 写失败测试：`app.inject({ method: 'GET', url: '/health' })` → 200，body `{ok:true}`。
- [ ] 运行 `pnpm -C apps/server test`，确认因缺 app 而失败。
- [ ] 建 pnpm workspace（root `pnpm-workspace.yaml` 只写 `apps/*`）；把依赖按 Tech Stack 写进 apps/server（dev: typescript、vitest、@types/node）。根 package.json 加 `server:dev` / `web:dev` 脚本，不改旧 packages。
- [ ] 实现 `buildApp` 与 `startServer`（`PORT` 默认 3001，`HOST` 127.0.0.1）；health 不查库。
- [ ] 测试通过，typecheck 通过，提交。

## Task 2: SQLite schema 与迁移

**Files:** `src/db/schema.ts`、`src/db/client.ts`、`src/db/migrate.ts`、`test/schema.test.ts`

**Interfaces:**
- Tables:
  - `app_roles(id text pk, name text unique not null, label text not null)`
  - `app_user_roles(user_id text pk, role_id text not null)`
  - `app_object_grants(role_id text, object_name text, row_filter text null, visible_props text null, primary key(role_id, object_name))`
  - `app_action_grants(role_id text, action_name text, primary key(role_id, action_name))`
  - `app_ontology_versions(id integer pk autoincrement, version integer not null unique, definition text not null, created_at integer not null, created_by text null)`
  - `app_instances(object_type text not null, id text not null, props text not null, version integer default 1 not null, updated_at integer not null, updated_by text null, primary key(object_type, id))`
  - better-auth 的表：`user`、`session`、`account`、`verification`（用 better-auth 文档的 SQLite schema；与上面表共用同一个库；不要手改其字段）。
- 由 `openDb(path)` 打开，执行 PRAGMA；`migrate(db)` 幂等建表。
- Test：新临时库 → migrate → 所有表存在；跑两次 migrate 不报错；插入重复 role 名被唯一约束拒绝；缺 role 插入 object_grant 必须抛错（foreign key 开）。

- [ ] 写 schema 测试（先红）。
- [ ] 增 schema 与 `openDb` / `migrate`（drizzle-kit 生成 migration 或等价的 SQL 文件）。
- [ ] 跑测试绿；提交。

## Task 3: better-auth 登录、会话与 `/api/me`

**Files:** `src/auth.ts`、`src/auth/require-user.ts`、`src/routes/me.ts`、`test/auth.test.ts`

**Interfaces:**
- `createAuth(db): betterAuth`，使用 drizzle adapter、email + password、`basePath: '/api/auth'`，secret 从 `BETTER_AUTH_SECRET` 读（测试中临时设）。
- Fastify 挂：`/api/auth/*` 交给 better-auth 的 Node handler。
- `GET /api/me`：未登录 401；已登录 200 → `{ id, email, name, role: {name,label} | null }`。
- `requireUser` 从会话 cookie 解析登录用户，挂 `request.user`（TypeScript 声明）。
- 新注册用户默认 **没有角色**（role = null）；有角色后 /api/me 返回它。

- [ ] 测试：未登录 GET /api/me → 401；用 sign-up 接口注册 → 200 + Set-Cookie；带 cookie /api/me → 200，role=null；登录后 cookie 解析正确。
- [ ] 实现 auth + 挂载 + /api/me（先红后绿）。
- [ ] 测试绿，提交。

## Task 4: 角色管理接口（admin 门禁、不能改自己）

**Files:** `src/routes/admin-users.ts`、`test/admin-users.test.ts`、seed roles → `src/db/seed-dev.ts`（角色常量也在 schema 附近）

**Interfaces:**
- `GET /api/admin/users` → 全部用户 + 当前 role（admin only，否则 403）
- `PUT /api/admin/users/:id/role` body `{ roleName: 'sales'|'manager'|'finance'|'admin' }` → 200；未知角色 400；**admin 不能改自己**（403 / 400）；非 admin 一律 403。
- 内置四个角色：sales(业务员)、manager(主管)、finance(财务)、admin(本体管理员)。
- 新用户无角色。

- [ ] 测试：设置两个用户（A 为 admin，B 无角色）；A 能把 B 设为 sales；B 调 admin 接口 403；A 改自己角色 403；未知角色 400。
- [ ] 实现路由与校验（先红后绿）；提交。

## Task 5: 权限判定 + 行级过滤 + 本体 / 数据接口（核心）

**Files:** `src/permissions/ability.ts`、`src/permissions/row-filter.ts`、`src/ontology/repository.ts`、`src/routes/ontology.ts`、`src/routes/data.ts`、`test/permissions.test.ts`、`test/data-api.test.ts`

**Interfaces:**
- `buildAbility(grants): Ability`：给定一个角色在库里的 grants（objectGrants + actionGrants），用 CASL 构造。
- `accessibleObjects(ability, ontology): string[]` — 有 objectGrant 的对象名。
- `visibleFields(ability, ontology, objectName): string[]` — 没列 visibleProps 表示全部属性；列出则有且仅有列出的。
- `rowCondition(ability, objectName): Record<string, unknown> | null` — null = 不限。
- `row-filter.ts`: `composeWhere(rowCondition, userFilter)` → 返回 `{ whereSql, params }` 或 Drizzle predicate。支持的语法：等值、`{ $in: [...] }`；用户 filter 只能与 rowCondition **AND**，绝不能替换/放宽。禁用/不认识的语法 → 400。
- `GET /api/ontology`：返回 `[{ name, displayName, properties }...]`，只含有 grant 的对象；可同时返回 links / actions（按授权过滤）。
- `GET /api/data/:objectType?limit=&offset=&filter=`：未授权对象 403；仅返回 visible props；结果 = 行级过滤后的 rows；limit 默认 50，最大 200。返回 `{ rows, total }`。
- 行过滤在 SQL 里做（不是先把全部查出来再过滤）。

- [ ] 先写权限/过滤测试（含「用户 filter 想放宽 rowFilter 但没成功」的用例、隐藏字段不出现在列表、未授权对象 403、limit 生效）。
- [ ] 写 fixture mini-ontology（customer + order + assignment）；造 2 个角色、3 个用户、若干行；grant sales: order rows owner=王强 且 visibleProps 隐藏 cost。
- [ ] 实现 ability、row-filter、repository、两条路由（先红后绿）。
- [ ] 跑全套测试绿；提交。

## Task 6: 开发种子与本地跑法

**Files:** `src/db/seed-dev.ts`、`package.json` scripts、`docs/RUNBOOK-REAL-ENV.md`（新）

**Interfaces:**
- `pnpm -C apps/server seed:dev`：清空并写入：4 角色、admin@local / sales@local 两个账号（密码从环境变量取或固定 dev 密码）、mini ontology、样例数据、sales 的 grant。**仅开发用**。
- 文档写明：环境变量（`PORT`、`BETTER_AUTH_SECRET`、`DATABASE_PATH`）、启动、登录、看什么。

- [ ] 实现 seed（重复执行幂等）；文档。
- [ ] 验证：启动服务 → admin 登录 → 可看用户列表 → 给 sales 配 grant → sales 登录只看得到被授权数据。
- [ ] 提交。

## Task 7: 最小 Web 界面（登录 → 本体 → 数据）

**Files:** `apps/web/*`、`apps/web/tests/smoke.spec.ts`

**Interfaces:**
- 页面：未登录 → 登录表单（email/password，调 `/api/auth/sign-in/email`）；登录后显示当前 user + role；本体列表（只列有授权的对象）；点对象 → 数据表（只显示可见字段）；无授权 → 空态与提示。
- 用 `fetch` + cookie（同源）即可；不需要路由库；不要引额外状态库让体量膨胀（TanStack Query 可留到下一轮）。

- [ ] 搭 Vite + React，配 `/api` 代理到 3001。
- [ ] 实现登录页、本体页、数据页；无权限空态。
- [ ] Playwright：起 server（seed 后）→ 登录 sales → 只看到有授权的对象和行；登录 admin → 看用户管理列。 
- [ ] 构建通过（`pnpm -C apps/web build`），提交。

## Task 8: 验收与收尾

- [ ] 全量：`pnpm -C apps/server test`、`tsc --noEmit`、`pnpm -C apps/web build`、Playwright smoke 全绿。
- [ ] 手写 4 条验收并实际走一遍：未登录 401；sales 看 order 只看到 owner=王强 的行且 cost 不出现；sales 把 filter 写成 owner=李四 → 0 行；no-role 用户啥也看不到。
- [ ] 更新 `docs/RUNBOOK-REAL-ENV.md` 增加命令；在 `ARCH-WEB.md` 的文件地址表加入 M1 代码位置；提交。
- [ ] 自检：没有为 M1 范围外的东西写代码；没有硬编码密钥。

## 验收条件（M1 完成定义）

1. 新环境按 runbook 能起服务；admin 登录、建/改用户角色；未授权用户看不到任何对象。
2. sales 只能看到 grant 的对象、列、行；带筛选参数无法越权。
3. `pnpm -C apps/server test` 全绿；web build 通过；Playwright smoke 通过。
4. 全部业务数据（含 auth 的 user/session）在 `app.sqlite`。
5. 没有用 M1 范围外的库/复杂度：没有 Redis、没有外部授权服务、没有 DSH 对话。

## 衔接的下一份计划（不在此计划实现）

- M2：候选提交/审批/复验/事务/审计、过期；本体版本与发布。
- M3：CSV 快照导入（批次/逐行报告/upsert/来源）。
- M4：DSH SDK 适配层 + MCP 工具 + 对话 UI + 兼容性冒烟（spike 已有可行性证据）。
- M5：部署（一台内网主机）、备份恢复、健康检查、E2E。
