# RUNBOOK：真实环境 M1（本地）

> 状态：M1（身份 / 角色 / 权限 / SQLite 本体与数据 API）本地可跑。**还不是试点版本**：尚无候选、审批、审计、CSV 导入、DSH 对话、备份。
> 目标读者：开发、产品经理。以下命令在 **PowerShell 7（pwsh）** 下验证过；Windows PowerShell 5.1 会把传给 curl.exe 的 JSON 引号剥掉，请用 `pwsh`，或直接用浏览器。

## 1. 准备

- Node.js ≥ 24、pnpm。
- 在仓库根目录 `ontology-agent/` 执行。

第一次：

```powershell
pnpm install
Copy-Item apps/server/.env.example apps/server/.env
```

打开 `apps/server/.env`，把 `BETTER_AUTH_SECRET` 换成随机字符串（至少 32 个字符）。生成一条可复制：

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 2. 环境变量

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `PORT` | 3001 | 服务端口 |
| `HOST` | 127.0.0.1 | 监听地址（本地） |
| `BETTER_AUTH_SECRET` | — | **必填**，登录签名密钥（≥ 32 字符） |
| `BETTER_AUTH_URL` | http://127.0.0.1:3001 | 登录回调使用的服务地址 |
| `BETTER_AUTH_TRUSTED_ORIGINS` | 未设置（`.env.example` 已填 http://127.0.0.1:5173） | 允许的额外 Origin（Vite 开发服务器的地址；多个用逗号分隔） |
| `DATABASE_PATH` | data/dev.sqlite | 业务 SQLite 文件（相对 apps/server 运行目录） |
| `WEB_DIST` | server 的 ../../web/dist | 构建后的 Web dist 路径；存在时才用 @fastify/static 托管 |
| `SEED_DEV_PASSWORD` | dev-password-123 | 两个开发账号的密码（仅 dev seed 用） |

`.env` 不进仓库（.gitignore 已忽略）；`apps/server/.env.example` 是模板。

## 3. 灌开发种子 → 启动

```powershell
pnpm -C apps/server seed:dev
pnpm -C apps/server dev
```

`seed:dev` 会**清空** `DATABASE_PATH` 的所有表再写入：4 个角色、两个账号、mini 本体（customer / order / assignment）、7 条样例数据、sales 的 1 条 object grant。**仅限开发**，不要对试点的真实库执行。

开发账号（密码 = `SEED_DEV_PASSWORD`，默认 `dev-password-123`）：

| 账号 | 角色 |
| --- | --- |
| admin@local.test | admin（本体管理员） |
| sales@local.test | sales（业务员） |

服务启动后：`http://127.0.0.1:3001/health` → `{ "ok": true }`。

再开一个终端跑 Web 界面：

```powershell
pnpm -C apps/web dev
```

打开 `http://127.0.0.1:5173` → 用 `sales@local.test` 或 `admin@local.test` 登录。Vite 把 `/api` 代理到 3001。

也可以只起后端、用构建产物（同源 3001，不需要 Vite）：

```powershell
pnpm -C apps/web build
# 重新启动 pnpm -C apps/server dev 后，打开 http://127.0.0.1:3001/
```

`buildApp({webDist})` 会在 `webDist` 存在时用 @fastify/static 托管 `apps/web/dist`（默认就是 server 启动时的 `../../web/dist`；可用 `WEB_DIST` 覆盖）。API 路由优先，静态页只挂在 `/` 下。

## 4. 看什么（用 curl 走一遍）

Windows 用 `curl.exe`；Cookie 存到 `cookies.txt`。

> better-auth 对改状态的登录请求要求同源 **Origin**：浏览器会自动带上；用 curl 时需手动加 `-H "Origin: http://127.0.0.1:3001"`（下面的命令已加）。

```powershell
# 登录 sales
curl.exe -s -c cookies-sales.txt -H "Content-Type: application/json" -H "Origin: http://127.0.0.1:3001" -d '{"email":"sales@local.test","password":"dev-password-123"}' http://127.0.0.1:3001/api/auth/sign-in/email

# 当前用户 + 角色
curl.exe -s -b cookies-sales.txt http://127.0.0.1:3001/api/me

# 只看得到被授权的对象（应只有 order），属性里没有 cost_usd
curl.exe -s -b cookies-sales.txt http://127.0.0.1:3001/api/ontology

# 只看得到 owner=王强 的 2 条订单，且没有 cost_usd 字段
curl.exe -s -b cookies-sales.txt http://127.0.0.1:3001/api/data/order
```

预期：`/api/data/order` 返回 `total: 2`、`rows` 只含 ORD-002 / ORD-003；字段只有 order_no / owner / total_amount_usd。

**越权测试**：用户筛选只能收窄，不能放宽。

```powershell
# owner=李四 → total 0
curl.exe -s -b cookies-sales.txt --get --data-urlencode 'filter={"owner":"李四"}' http://127.0.0.1:3001/api/data/order

# $in 李四+王强 → 仍只有 2 条 王强
curl.exe -s -b cookies-sales.txt --get --data-urlencode 'filter={"owner":{"$in":["李四","王强"]}}' http://127.0.0.1:3001/api/data/order

# 未授权或不存在对象 → 同一 403（不给枚举存在性）
curl.exe -s -i -b cookies-sales.txt http://127.0.0.1:3001/api/data/customer
curl.exe -s -i -b cookies-sales.txt http://127.0.0.1:3001/api/data/nope
```

管理员（`admin@local.test`）登录后：

```powershell
curl.exe -s -c cookies-admin.txt -H "Content-Type: application/json" -H "Origin: http://127.0.0.1:3001" -d '{"email":"admin@local.test","password":"dev-password-123"}' http://127.0.0.1:3001/api/auth/sign-in/email
curl.exe -s -b cookies-admin.txt http://127.0.0.1:3001/api/admin/users
```

可看到用户 + 角色；`PUT /api/admin/users/:id/role` 可改别人的角色（不能改自己的，非 admin 403）。

## 5. 数据模型与限制（M1）

- 授权数据：`app_object_grants(role_id, object_name, row_filter JSON, visible_props JSON)`、`app_action_grants`。**M1 还没有配置 grant 的界面/接口**，由 seed 或 SQL 写入。
- 行级过滤：`{"owner":"王强"}` 等值、`{"owner":{"$in":[...]}}`；用户传入的 `filter` 永远与 grant 条件 AND。未知操作符 → 400。
- `filter` 只能用**当前用户看得到的字段**；隐藏字段 / 未知字段 → 400（避免用 `filter` + `total` 做隐藏值侧信道）。
- 字段可见性：`visible_props` 为 null 表示全部；数组表示仅这些。
- 所有数据在一个 SQLite：`DATABASE_PATH`（better-auth 的 user/session/account/verification 也在里面）。
- `/api/ontology` 只返回当前用户有 grant 的对象，并删掉不可见属性。
- 数据 API：`GET /api/data/:objectType?limit=&offset=&filter=`，limit 默认 50、最大 200；返回 `{objectType,total,rows:[{id,props,version}]}`。

## 6. 已知未做（M1 之外）

候选、审批、复验/事务、审计、CSV 导入、本体版本管理、DSH 对话与 MCP 工具、部署/备份。见 [M1 实施计划](./superpowers/plans/2026-12-26-real-env-m1-foundation.md) 的 M2–M5。

## 7. 测试

```powershell
pnpm -C apps/server test
pnpm -C apps/server typecheck
pnpm -C apps/web build
pnpm -C apps/web test   # Playwright：自动 seed 并起 3001 + 5173
```

Playwright 使用本机 Chrome（channel chrome）；需要 3001/5173 端口空闲；每次运行会自动 seed 到 `data/e2e.sqlite`。
