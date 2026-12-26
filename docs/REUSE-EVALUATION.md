# 开源复用评估：真实环境第一轮试点

| 项目 | 内容 |
| --- | --- |
| 状态 | 评审结论（2026-12-26），供产品经理决策与 2–3 天技术验证使用 |
| 依据 | [ARCH-WEB.md](./ARCH-WEB.md)（v2，2026-12-26）；[PRD-003](./PRD-003.md)；[PRD-003](./PRD-003.md) |
| 范围 | 试点：1 家企业、≤10 人、1 个业务域、单机、SQLite、独立 Web 服务、DSH 做 Agent 运行时、MCP 做工具接口；只开 3 个 internal-write 动作，不碰钱 |
| 核实口径 | 许可证、star、最近推送与 npm 版本均为 2026-12-26 查询；star 只是参考，不等于质量 |

> **一句话结论：外围通用件用成熟开源，业务主干坚持自建。** 登录、权限判定、Web 框架、SQLite 访问、UI 与表格、表单校验、解析、Markdown 安全渲染、MCP 协议都值得用现成库；本体、权限数据与行级过滤 SQL、权限管理界面、审批、审计、CSV 导入业务编排、DSH 接入必须自己写。工作流引擎、外部权限平台、通知中台、密钥平台、Redis 队列，这期都不引入。
>
> **粗估节省：约 37 人天（相对“全部自己写”，区间约 33–42 人天）。** 这是排序用的毛估，误差按 ±40–50% 看；ARCH-WEB 的 6–8 周已经是复用后的剩余工期，不能再拿这 37 天去扣。若全部自建，粗估会从 6–8 周涨到约 13–15 周。

## 0. 给产品经理的 6 条结论

1. **可以直接用的组合**：`better-auth`（登录）+ `CASL`（权限判定）+ `Fastify`（Web 框架）+ `Drizzle ORM + better-sqlite3`（SQLite）+ `React + Vite + shadcn/ui + TanStack Table`（界面与表格）+ `react-hook-form + Zod`（表单与校验）+ `pino`（日志）+ `Vitest + Playwright`（测试）+ `csv-parse`（CSV）+ `react-markdown`（对话内容渲染）。全部是 MIT / Apache-2.0 / BSD / ISC 许可。
2. **只部分用**：`croner` 只负责定时触发，任务表/待发件箱/崩溃恢复自己建；密钥用 Node 内置环境变量加载 + 启动校验，不引密钥平台；备份先用 SQLite 原生能力，不引 Litestream；IM 通知直接发厂商机器人 Webhook，不引通知中台。
3. **必须先纠正的一个选型**：任务里点名的 `@modelcontextprotocol/sdk` 在评估日已是 **v1 旧包**；官方 v2 是 `@modelcontextprotocol/server` + `@modelcontextprotocol/fastify`。本机安装的 DSH 0.4.0-alpha.2 的 MCP 客户端已经依赖 v2 客户端 `@modelcontextprotocol/client` 2.2.0。新服务应直接用 v2，并在 2–3 天验证里跑通与 DSH 的握手。**2026-12-26 已实测：v2 server 与 DSH 0.4.0-alpha.2 通（见 [SPIKE-DSH-SDK.md](./SPIKE-DSH-SDK.md)）。**
4. **必须自建、不要硬凑开源**：本体引擎、权限数据模型、行级过滤转 SQL、权限管理界面、审批状态机、审计、CSV 导入编排、DSH 适配层。**审批不需要 Temporal / Camunda**：它短、在本地、必须和业务数据同事务，引外部引擎会把最关键的“批准→复验→执行→审计”拆到两个系统里。
5. **许可证全部选干净的**：核心链路只选 MIT / Apache-2.0 / BSD / ISC。排除 AGPL（PM2）、BSL（Restate、immudb）、SSPL（Inngest 自托管服务端）、源可用（Camunda 8 核心）、混合商业（MUI X Pro、AG Grid Enterprise、Novu 企业目录、Sentry 后端）。以后若要对外销售，今天就不要把这些放进核心链路。
6. **“没有合适开源”本身就是结论**：审批、审计、行级过滤不是“还没找到”，而是它们和本体的业务规则绑在一起。硬引一个平台，会多一个服务、多一套模型，却省不掉最关键的部分。

**需要产品经理现在知晓或确认的 4 件事**

- 试点期**不做邮件/IM 通知**（按 PRD-003 G11 后置），审批只在工作台；P1 再加，届时再决定用企业 SMTP 还是 IM 机器人。
- 备份先用每日快照，**RPO 约 24 小时**。如果试点要求“最多丢几十分钟”，需要提前引入 Litestream/异地复制并增加运维；PRD 的验收只要求“备份恢复演练成功 1 次”，每日快照满足。
- **服务器装在哪、用 Linux 还是 Windows、有没有内网域名/HTTPS**，会影响反向代理、Cookie 和进程守护，最好在技术验证前定；企业 IT 侧还可能需要开防火墙、给内网证书。
- 密钥放在**服务器环境变量或受控文件**里，不上 Vault / Infisical。若企业安全要求“必须集中密钥平台”，需要另行评估并增加工期。

## 1. 评估口径

- **“用 / 部分用 / 不用 / 自建”**：用 = 试点直接采用；部分用 = 只采用其中一部分，其余仍自建；不用 = 评估后不引入；自建 = 没有合适开源，自己写。
- **节省天数**：相对“完全自己写这个模块”的毛估，已扣掉接入成本，不含后续升级与运维；只用于决定“先做哪个、别自己写什么”，**不是排期承诺**。
- **活跃度**：主要看 GitHub 最近推送日期与 npm 当前版本；有些小工具（如 `rehype-sanitize`）多年不更新但接口稳定，标为“低变动”而非“废弃”。
- **判断顺序**：安全和正确性（登录、权限、审批、审计、MCP 鉴权）＞ 协议与标准（MCP、SQLite）＞ 小而少依赖、可替换 ＞ 开发速度。
- **试点假设**：单机、单进程写业务库、≤10 人、内网；DSH 独立安装、不钉版本；不引 Redis / PostgreSQL / Kubernetes；external-effect 全部关闭；本体试点期冻结。

## 2. 逐模块评估

### 2.1 登录与会话

**结论：用 `better-auth`（MIT）。** 浏览器用它的会话 Cookie；MCP 的对话令牌单独发放，不复用浏览器 Cookie。

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| [better-auth](https://github.com/better-auth/better-auth) | MIT；约 3.1 万 star；最近推送 2026-12-23；npm 1.7.32；有官方 Fastify 接入文档、admin / access-control / SSO 插件 | **选它**。开箱提供邮箱密码、会话 Cookie、CSRF、可信来源、限流；后续企业 SSO 有 OIDC/SAML 插件入口（`@better-auth/sso`，MIT） |
| [Auth.js / NextAuth](https://github.com/nextauthjs/next-auth) | ISC；约 2.8 万 star；最近推送 2026-07-22；社区资料称 v5 仍为 beta、更新偏慢（未找到官方“维护模式”公告，标注待核实） | 不用。更贴 Next.js；独立 Fastify 接入要自己拼；更新节奏明显慢于 better-auth |
| [Keycloak](https://github.com/keycloak/keycloak) | Apache-2.0；约 3.9 万 star；最近推送 2026-12-24 | 暂不用。企业 SSO/多组织时再评估；10 人试点多一个 Java 服务不划算 |

- **收益**：省掉密码哈希、会话 Cookie、CSRF、可信来源、登录限流、用户管理等最容易写错的安全活；后续接企业 SSO 不用推倒重来。
- **成本（接入 + 维护）**：约 0.5–1.5 天接 Fastify + Drizzle；升级时跟 schema 与插件变化；需要在反向代理后真实验证 Cookie/会话。
- **风险**：admin 插件的“模拟登录（impersonate）”与“审计到人”冲突，试点**必须关闭/不暴露**；better-auth 的 admin 只管平台管理，业务角色仍用我们自己的表；密码重置依赖邮件，试点先由管理员重置（邮件 P1 再做）；生产前配好 `trustedOrigins`、Secure Cookie、登录限流。
- **节省**：约 **4 人天**（3–5 天）。

### 2.2 角色 / 权限判定

**结论：用 `CASL`（`@casl/ability`，MIT）做“能不能”的判定核心；“角色 → 行条件 → SQL”自己写。**

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| [CASL](https://github.com/stalniy/casl) | MIT；约 7,100 star；最近推送 2026-12-26；npm 7.1.4 | **选它**。动作、对象、字段、条件都能表达；`can()` 判定、`accessibleBy()` 帮忙生成过滤条件 |
| [Casbin](https://github.com/casbin/node-casbin) | Apache-2.0；node-casbin 约 2,900 star；最近推送 2026-12-26 | 不用。要学它的模型和策略语法；列表过滤仍要应用自己构造；换不到关键能力 |
| [OpenFGA](https://github.com/openfga/openfga) | Apache-2.0；约 6,300 star；最近推送 2026-12-23 | 不用。多一个授权服务和一套数据；3 个业务角色用不上关系型授权模型 |

- **收益**：少写判定框架；条件、字段级、动作级用统一写法，业务规则集中在一处。
- **成本（接入 + 维护）**：约 1–2 天把“角色 → 对象/字段/动作/行条件”构造成 ability；Drizzle 条件对象的一小段翻译要自写（约 0.5–1 天）；权限管理界面仍自建。
- **风险**：只在服务端判定；每条读取路径（REST、MCP、导出、审计）都要过同一个门禁；用户查询条件只能**收窄**、永远取交集；条件转 SQL 要注意列名/类型，不能拼接用户输入。若技术验证发现映射别扭，按 ARCH 的退路改成 200–300 行自建判定，**不硬上**。
- **注意**：管理员的“审批定义候选/改权限”门禁、禁止自批，属于业务规则，CASL 不替你做。
- **节省**：约 **1.5 人天**（1–2 天）。

### 2.3 Web 框架

**结论：用 `Fastify 5`（MIT）。**

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| [Fastify](https://github.com/fastify/fastify) | MIT；约 3.76 万 star；最近推送 2026-12-23；npm 5.12.10 | **选它**。内置 pino、校验与插件体系，官方 MCP v2 的 Fastify 适配要求 `fastify ^5.2.0`，正好对上 |
| [Hono](https://github.com/honojs/hono) | MIT；约 3.37 万 star；最近推送 2026-12-26；npm 5.0.6 | 备选。更轻、Web 标准、可跨运行时；Node 侧插件与运维经验少一些 |
| Express | MIT；npm 5.3.0；长期维护、生态最大 | 不用。路由/日志/校验都要自己拼更多东西；不是它不行，是 Fastify 更省 |

- **收益**：路由、校验、日志、插件、SSE、限流、上传都有成熟件；和 MCP v2 的 Fastify 适配、pino 日志天然衔接。
- **成本（接入 + 维护）**：骨架约 0.5–1 天；团队学习成本低；跟着 Fastify 5 的插件版本走。
- **风险**：大版本和插件版本要对齐（Fastify 5 插件不支持旧版）；别把 Fastify 的类型/请求对象写进业务核心；SSE 要关掉反向代理缓冲；CSV 上传的 body 限制要在框架和代理两层都设。
- **节省**：约 **2.5 人天**（2–3 天）。

### 2.4 SQLite 访问与迁移

**结论：用 `Drizzle ORM`（Apache-2.0）+ `better-sqlite3`（MIT）+ `drizzle-kit`（MIT）。**

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| [Drizzle ORM](https://github.com/drizzle-team/drizzle-orm) + [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) | Drizzle 约 3.67 万 star、最近推送 2026-12-25、npm 0.45.4；drizzle-kit 0.31.11；better-sqlite3 约 7,600 star、最近推送 2026-11-14、npm 13.2.0 | **选它**。类型化查询 + 生成 SQL 迁移；原生支持 better-sqlite3、`node:sqlite`、libSQL，留了换驱动的余地 |
| [Kysely](https://github.com/kysely-org/kysely) + better-sqlite3 | MIT；约 1.45 万 star；最近推送 2026-12-26；npm 0.29.x | 备选。SQL 查询构造好、更薄；迁移要自己组织；没有 Drizzle 那种 schema 差异生成 |
| [Prisma](https://github.com/prisma/prisma) | Apache-2.0；约 4.78 万 star；最近推送 2026-12-26 | 不用。体量和工具链对“一个 SQLite 文件”偏重；生成客户端与 SQL 迁移不是我们需要的复杂度 |

- **收益**：schema 即代码；`drizzle-kit generate` 产出可审阅的 SQL 迁移；事务、查询、类型提示省掉大量手写 SQL；对象版本/乐观锁/审计同事务更好写。
- **成本（接入 + 维护）**：约 1 天搭 schema 与迁移流；团队熟悉 Drizzle 写法；同步驱动的事务写法要统一。
- **风险**：Drizzle 0.45.x 尚未到 1.0，迭代快，**锁定次版本**；迁移 SQL 必须人审，生产不用 `push`；启动迁移前先备份；`better-sqlite3` 是原生模块，要确保目标服务器 Node 24 有可用预编译包/构建工具，否则安装会卡；打开数据库必须设 WAL、foreign_keys、busy_timeout；业务写入只允许一个进程；事务里不要 `await` 外部调用。若原生模块成为障碍，可评估 Drizzle 的 `node:sqlite` 驱动（需验证成熟度）。
- **节省**：约 **2 人天**（1.5–2.5 天）。

### 2.5 UI 组件与数据表

**结论：用 `React + Vite + shadcn/ui + TanStack Table`（均 MIT）。**

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| [shadcn/ui](https://github.com/shadcn-ui/ui) + [TanStack Table](https://github.com/TanStack/table) | shadcn/ui MIT；约 13.2 万 star；最近推送 2026-12-26。TanStack Table MIT；约 2.9 万 star；最近推送 2026-12-25；npm 9.3.8 | **选它**。组件代码拷入仓库，样式和交互可控；Table 无头，分页/排序/筛选自己掌控；长期维护成本最低 |
| [Ant Design](https://github.com/ant-design/ant-design) + [ProComponents](https://github.com/ant-design/pro-components) | MIT；Ant Design 约 10 万 star、ProComponents 约 4,900 star；均活跃（2026-12-26） | 备选。表格、表单、页面脚手架开箱即用，中文资料多；设计风格和包体更重 |
| [MUI](https://github.com/mui/material-ui) + MUI X Data Grid | MUI MIT（约 10 万 star）；MUI X 社区版 MIT，Pro/Premium 商业许可；MUI X 最近推送 2026-12-26 | 不用。若用了 Pro 功能就进入商业许可；为试点多一层付费/合规判断 |

- **收益**：Radix 无障碍底座、现成页面样式、表格分页/排序/筛选省 3–5 天；shadcn 把代码交给我们，不被组件库的版式绑死。
- **成本（接入 + 维护）**：约 1–2 天搭 Vite + Tailwind + 路由 + 基础布局；每个业务表格仍需自己拼列和操作；shadcn 组件后续升级要手动合并。
- **风险**：shadcn 组件进入仓库后就是“我们的代码”，来自第三方 registry 的组件要当外部代码审查；TanStack Table v9 是较新大版本，先确认示例/API 与团队熟悉度；表格必须服务端分页（PRD G4），不能一次拉全量；无障碍与键盘操作要测；导出 CSV 的公式注入自己处理。
- **节省**：约 **4 人天**（3–5 天）。

### 2.6 表单与校验

**结论：用 `react-hook-form + Zod`（均 MIT），服务端用同一套 Zod schema 再校验一遍。**

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| [react-hook-form](https://github.com/react-hook-form/react-hook-form) + [Zod](https://github.com/colinhacks/zod) | MIT；RHF 约 4.5 万 star、推送 2026-12-26、npm 7.94.0；Zod 约 4.47 万 star、推送 2026-12-23、npm 4.6.7 | **选它**。表单状态/错误/提交最省心；Zod 可同时用于浏览器、REST、MCP 工具参数 |
| TanStack Form + Zod | MIT；约 6,800 star；最近推送 2026-12-25 | 备选。类型安全好；生态与现成示例少于 RHF |
| Formik + Yup | Formik Apache-2.0（约 3.4 万 star；最近推送 2025-11-10）；Yup MIT（约 2.36 万 star；推送 2026-12-22） | 不用。Formik 更新明显慢；新项目没有理由起在旧组合上 |

- **收益**：表单状态、错误提示、提交/禁用统一；Zod 一套规则前后端复用，MCP v2 也要求 Zod ^4.2（我们选 4.6.7，正好匹配）；少一半校验代码。
- **成本（接入 + 维护）**：约 1–2 天；按 shadcn 的 Form 封装一层即可；后续字段变更主要改 schema。
- **风险**：Zod 3 到 4 有 API 差异，照旧教程写会踩坑；前端校验不是安全边界，服务端（REST/MCP/导入）**必须**重验；无权字段不要先放进前端 schema 再隐藏；CSV 导入/本体定义校验与服务端共享 schema，别各写一套。
- **节省**：约 **2 人天**（1.5–2.5 天）。

### 2.7 后台任务 / 定时

**结论：部分用。用 `croner`（MIT）解析与触发定时，任务的持久化、重试、恢复用 SQLite 自己建。不引 Redis 队列。**

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| [croner](https://github.com/Hexagon/croner) | MIT；约 2,600 star；最近推送 2026-12-26；npm 11.2.1 | **只用来定时触发**。纯内存调度，不负责持久化；足够做“每分钟扫一次” |
| [BullMQ](https://github.com/taskforcesh/bullmq) | MIT；约 9,700 star；最近推送 2026-12-26 | 不用。要 Redis，试点多一个常驻中间件；为 10 人增加运维不值 |
| [pg-boss](https://github.com/timgit/pg-boss) | MIT；约 4,200 star；最近推送 2026-12-21 | 不用。依赖 PostgreSQL，与“SQLite 唯一数据库”的决定冲突 |

- **收益**：cron 解析、时区、错过触发的边界少写；队列语义（任务表、状态、重试、幂等）自己掌控，和业务库同事务、同备份。
- **成本（接入 + 维护）**：croner 约半天；任务表 + 待发件箱 + 启动恢复 + 重试，本来就属于业务核心，约 1–2 天（不计入“节省”）。
- **风险**：croner 进程重启后会丢内存里的调度，启动时必须重新注册，真正的待办必须在数据库；表里要有认领/租约/尝试次数/幂等键，崩溃后能扫出卡住的任务；**只允许一个进程**跑调度；候选过期要“读取时先结算 + 定时兜底”；备份、清理这类定时任务应由 systemd timer / 计划任务从进程外触发，否则应用挂了备份也停。
- **节省**：约 **1 人天**（0.5–1.5 天）。

### 2.8 日志与可观测

**结论：用 `pino`（MIT，Fastify 内置）+ 明确的请求号/用户号/候选号与脱敏；OpenTelemetry、Sentry 这期不上。**

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| [pino](https://github.com/pinojs/pino) | MIT；约 1.83 万 star；最近推送 2026-12-21；npm 10.4.0 | **选它**。Fastify 默认日志；结构化 JSON、请求串联、脱敏配置都能用 |
| [OpenTelemetry JS](https://github.com/open-telemetry/opentelemetry-js) | Apache-2.0；约 3,600 star；最近推送 2026-12-23 | 暂不用。链路追踪/指标标准方案；等有多个服务或性能问题再引 |
| [Sentry](https://github.com/getsentry/sentry-javascript) | SDK 为 MIT；Sentry 后端为 FSL-1.1-Apache-2.0（非 OSI，限制做同类商业服务）；最近推送 2026-12-25 | 不用。10 人试点用日志 + 健康检查 + 告警足够；Sentry 自托管重、SaaS 涉及数据出内网 |

- **收益**：结构化日志、请求 ID、错误堆栈、脱敏开箱；`/health` 检查业务库和 DSH 子进程状态，排障成本低。
- **成本（接入 + 维护）**：0.5–1 天定日志字段、脱敏规则、健康检查、轮转；无需新服务。
- **风险**：日志可能带客户名、金额、令牌、CSV 行内容——**必须**设 `redact` 路径，Authorization/Cookie/密码/API Key 永不入日志；pino 是运维日志，不是审计，审计必须落 SQLite 且同事务；告警这期可以先用“每日看错误日志 + 健康检查失败人工通知”，不要把“没告警”当成“没问题”；日志轮转与保留别依赖进程内存。
- **节省**：约 **1 人天**（0.5–1.5 天）。

### 2.9 测试 / E2E

**结论：用 `Vitest`（MIT）做前端/TS 单测，`Playwright`（Apache-2.0）做真实浏览器 E2E；现有 core 的 `node:test` 保留。不用 Cypress。**

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| [Vitest](https://github.com/vitest-dev/vitest) | MIT；约 1.77 万 star；最近推送 2026-12-24；npm 5.1.2 | **选它**做前端/TS 单测与组件测试；和 Vite 一体配置 |
| [Playwright](https://github.com/microsoft/playwright) | Apache-2.0；约 10.3 万 star；最近推送 2026-12-26；npm 1.66.1 | **选它**做 E2E：登录、角色隔离、审批、禁止自批、并发批准、备份恢复提示 |
| [Cypress](https://github.com/cypress-io/cypress) | MIT；约 5.1 万 star；最近推送 2026-12-26；npm 16.7.0 | 不用。Playwright 多浏览器/并发/追踪更合适；不必同时养两套 E2E |

- **收益**：真实浏览器覆盖“登录→筛选→审批→审计”的用户路径；单测跑得快；现有 `node:test` 不用迁。
- **成本（接入 + 维护）**：约 1–2 天搭 CI、固定测试数据、起停服务；E2E 用例本身的编写时间省不掉（约 2–4 天，属于项目必要工作）。
- **风险**：真实模型输出不稳定，E2E 用**种子数据库 + 假的/脚本化的 DSH 事件流**，真实 DSH 只做单独的兼容性冒烟；Playwright 浏览器下载与 CI 缓存要考虑；敏感数据可能进 trace/录像，CI 产物要限制访问；必须专门测“查询条件不能放宽行过滤、不能自批、并发布不能双写、失败/驳回也留审计、备份能恢复”——这些是 PRD 验收的底线。
- **节省**：约 **1.5 人天**（1–2 天）。

### 2.10 CSV 解析与导入

**结论：用 `csv-parse`（MIT）+ `iconv-lite`（MIT）做解析与编码；字段映射、逐行报告、upsert、批次追溯自己写。**

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| [csv-parse](https://github.com/adaltas/node-csv) | MIT；约 4,300 star；最近推送 2026-12-14；npm 7.0.3 | **选它**。服务端流式解析，引号/换行/BOM 处理可靠；`bom: true` 必须开 |
| [Papa Parse](https://github.com/mholt/PapaParse) | MIT；约 1.36 万 star；最近推送 2026-12-24；npm 5.7.2 | 备选。浏览器端预览体验好，也有 Node 流式；服务端主解析选 csv-parse 即可，不重复引两套 |
| [ExcelJS](https://github.com/exceljs/exceljs) | MIT；约 1.55 万 star；最近推送 2025-01-21（较慢） | 暂不用。试点只做 CSV；企业给 XLSX 时再评估，注意它近一年更新慢 |

- **关键提醒**：csv-parse 的 `encoding` 只支持 Node 内置编码（utf8、utf16le、latin1 等；**不含 GBK/GB18030**）。企业 ERP 导出的 GBK CSV 要先用 `iconv-lite` 转成 UTF-8，或自行按字节转码；否则会乱码。
- **收益**：少写一个容易在引号、字段内换行、BOM、超大文件上出错的 CSV 解析器（省 1–2 天）；编码转换用成熟的 iconv-lite。
- **成本（接入 + 维护）**：解析约 0.5–1 天；**导入业务编排（批次、映射、逐行错误、拒绝报告、upsert、来源批次/行号）约 3–5 天，属于自建核心，不因复用而减少**。
- **风险**：编码/分隔符/表头识别错误；超大文件的内存与超时；重复业务键；部分行失败时不能“半导入”——先落暂存再在事务里 upsert；必须保留每行原始来源；导出 CSV 时防公式注入（以 `=`、`+`、`-`、`@` 开头的单元格）；**绝不能沿用演示版“导入前清空数据”的做法**。
- **节省**：约 **1.5 人天**（1–2 天）。

### 2.11 邮件 / IM 通知

**结论：试点期不用（按 PRD-003 G11 后置）；到 P1 再选 `Nodemailer`（MIT-0）或企业 IM 机器人 Webhook。不用 Novu。**

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| [Nodemailer](https://github.com/nodemailer/nodemailer) | MIT-0；约 1.77 万 star；最近推送 2026-12-26；npm 11.4.0 | P1 备选。企业有 SMTP 时直接接；成熟、无额外服务 |
| [Resend](https://github.com/resend/resend-node) | SDK MIT；约 1,000 star；最近推送 2026-12-26；npm 6.51.2（商业邮件服务） | 备选。API 简单；但依赖外部服务与网络可达性，企业数据出内网需评估 |
| [Novu](https://github.com/novuhq/novu) | 核心 MIT + 企业目录专有许可（`LICENSE-ENTERPRISE`）；约 4.05 万 star；最近推送 2026-12-24 | 不用。多通道通知中台，体量和运维远超“审批提醒”；许可为混合模式 |

- **IM 说明**：企业微信、钉钉、飞书都有群机器人 Webhook，直接 `fetch` 发 JSON 即可，通常不需要引 SDK；各家的频率限制与重试策略以官方文档为准（本次未逐家核实，标注待验证）。
- **收益（P1）**：少写 SMTP 协议和重试；IM 直连几乎没有接入成本。
- **成本（P1）**：约 1–2 天（模板、发件箱、重试、去重、配置）；试点期 0。
- **风险**：邮件可达性/进垃圾箱（尤其国内企业邮箱）；Webhook 有频率限制，要重试和去重；通知是“副作用”，**不能在审批事务里同步发送**，应在提交后写 outbox、异步发送，失败不回滚审批；模板里别放敏感数据；密钥放环境变量；不要把通知做成审批的前置条件。
- **节省**：试点 **0**；P1 约 **1–2 人天**（不计入 37 天合计）。

### 2.12 Markdown 渲染与前端安全

**结论：用 `react-markdown` + `remark-gfm` + `rehype-sanitize`（均 MIT）。默认不渲染原始 HTML；如需原始 HTML，再加 `DOMPurify`（MPL-2.0 OR Apache-2.0）。**

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| [react-markdown](https://github.com/remarkjs/react-markdown)（+ remark-gfm、rehype-sanitize） | MIT；约 1.6 万 star；最近推送 2026-10-03；npm 10.1.0；remark-gfm 低变动；rehype-sanitize 低变动 | **选它**。默认不执行 HTML（无 `dangerouslySetInnerHTML`）；100% CommonMark，GFM 用插件；可自定义链接/图片组件 |
| [markdown-it](https://github.com/markdown-it/markdown-it) + DOMPurify | markdown-it MIT（约 2.2 万 star；推送 2026-12-23）；DOMPurify MPL-2.0 OR Apache-2.0（约 1.76 万 star；推送 2026-12-26） | 备选。更底层，要自己 `dangerouslySetInnerHTML` + 消毒；多一层风险 |
| [marked](https://github.com/markedjs/marked) + DOMPurify | marked MIT（约 3.7 万 star；推送 2026-12-26；npm 18.4.4）；DOMPurify 同上 | 备选。同样要自己消毒；不用于 React 时不如 react-markdown 直接 |

- **收益**：安全默认值 + 成熟渲染，省 2–3 天写解析和 XSS 防护；对话里 agent 输出的表格、列表、代码块直接可用。
- **成本（接入 + 维护）**：0.5–1 天接组件、自定义链接/图片、样式、CSP 配合。
- **风险**：**不要**为图省事开 `rehype-raw` 而不消毒；默认允许的 Markdown 图片会请求外链，可能泄露查看者 IP/跟踪像素——用自定义 `img` 组件屏蔽远程图片，或 CSP `img-src` 白名单；外链钓鱼——自定义链接组件显示域名/外链提示并加 `rel="noopener noreferrer"`；不要把模型输出拼到 `dangerouslySetInnerHTML`；配置 CSP 并做 XSS 用例回归。
- **节省**：约 **2.5 人天**（2–3 天）。

### 2.13 API 层（REST / tRPC）

**结论：用 REST + Fastify + Zod + OpenAPI（`@fastify/swagger`）。不用 tRPC、GraphQL。**

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| REST + [@fastify/swagger](https://github.com/fastify/fastify-swagger) + fastify-type-provider-zod | 均 MIT；swagger 插件约 1,100 star、推送 2026-12-23；type provider npm 7.0.0 | **选它**。浏览器、curl、DSH/MCP、运维都能用；Zod 做入参校验；OpenAPI 产出接口文档与客户端类型 |
| [tRPC](https://github.com/trpc/trpc) | MIT；约 4.1 万 star；最近推送 2026-12-26；@trpc/server 11.37.2 | 不用。TS 端到端类型很好，但把前后端绑成同构项目；MCP/外部调用/流式调试不如 REST 直白 |
| [GraphQL Yoga](https://github.com/dotansimha/graphql-yoga) | MIT；约 8,500 star；最近推送 2026-12-23 | 不用。对这几个页面和工具接口，GraphQL 的灵活度用不上，复杂度更高 |

- **备注**：`ts-rest` 曾是不错的契约式 REST 候选，但仓库已归档（约 3,300 star，最近推送 2026-10-26，MIT），不选。
- **收益**：接口简单可调试；Zod 复用；OpenAPI 省接口文档和前端类型手写；SSE 单独走一个端点即可。
- **成本（接入 + 维护）**：约 1–2 天搭路由规范、错误格式、OpenAPI、鉴权钩子；客户端类型用 OpenAPI 生成或手写薄封装。
- **风险**：REST 契约漂移要靠生成/测试兜；SSE 断线重连必须能按会话/游标从数据库补事件，不能只依赖内存流；`EventSource` 不能自定义请求头，依赖 Cookie 会话；Cookie 写接口要 CSRF 防护；批准/提交/导入要有幂等键；MCP 是独立协议端点，不经过 REST，但共用权限与业务服务。
- **节省**：约 **2 人天**（1.5–2.5 天）。

### 2.14 部署与反向代理

**结论：新装单机优先 `Caddy`（Apache-2.0）；运维已有 nginx 就用 nginx（BSD-2）。进程守护 Linux 用 systemd，Windows 用 WinSW（MIT）。不引 Traefik/Docker 编排；不用 PM2（AGPL-3.0）。**

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| [Caddy](https://github.com/caddyserver/caddy) | Apache-2.0；约 8 万 star；最近推送 2026-12-24 | **优先**。配置少，自动 HTTPS（需域名/DNS 可达）；内网可配内部证书 |
| [nginx](https://github.com/nginx/nginx) | BSD-2-Clause；约 3.47 万 star；最近推送 2026-12-25 | 已有 nginx 运维经验时用它；TLS 与 SSE 配置要手写 |
| [Traefik](https://github.com/traefik/traefik) | MIT；约 6.6 万 star；最近推送 2026-12-24 | 不用。面向容器动态发现；单机试点不需要 |

- **收益**：TLS、静态资源、反向代理、SSE 缓冲控制、上传大小限制、进程守护、日志轮转都有成熟做法，省 1–2 天自己折腾。
- **成本（接入 + 维护）**：约 0.5–1.5 天；若需要内网域名/证书，企业 IT 配合时间另计。
- **风险**：HTTPS 下 Cookie 才能 `Secure`；若只走内网 HTTP，要明确接受并限制来源网络；代理要正确传 `X-Forwarded-*`，应用只信任该代理；应用监听 `127.0.0.1`，只暴露代理；SSE 关闭代理缓冲；上传大小在代理与应用两层都设；防火墙与访问控制；**提前定 Linux/Windows**——Windows 还要处理服务账号、文件 ACL、路径和备份脚本；准备升级/回退步骤。
- **节省**：约 **1.5 人天**（1–2 天）。

### 2.15 备份

**结论：部分用。用 SQLite 原生在线备份 API / `VACUUM INTO` + 自建快照、校验、保留、恢复演练脚本；Litestream、restic 先不引，留作后续。**

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| SQLite 原生在线备份 API / `VACUUM INTO` | SQLite 属公有领域（public domain）；`VACUUM INTO` 生成一致快照，在线备份 API 可增量复制 | **选它**。无需新服务；启动/定时执行；快照后做 `integrity_check` |
| [Litestream](https://github.com/benbjohnson/litestream) | Apache-2.0；约 1.49 万 star；最近推送 2026-12-26；README 标注 beta | 暂不用。持续复制、RPO 更低，但会给源库加 `_litestream_lock` 表；DSH 的会话库归 DSH 管，未与 DSH 协调前不能让它改 DSH 的库；为 10 人试点增加一个常驻进程和恢复知识不划算 |
| [restic](https://github.com/restic/restic) | BSD-2-Clause；约 3.82 万 star；最近推送 2026-12-24 | 暂不用。加密异地备份成熟；等需要“另一台机器/对象存储”时加，试点先复制到另一块盘/共享目录 |

- **收益**：一致性快照、校验、恢复都有原生支持，少写“备份完才发现不可恢复”的代码；省约 1 天。
- **成本（接入 + 维护）**：约 1–2 天写脚本 + 保留策略 + **完整恢复演练**（PRD 验收项）；之后每天自动跑。
- **风险**：**不能直接拷贝正在写的 SQLite 文件**（WAL 下会损坏/不一致）；`VACUUM INTO` 被中断可能留下损坏的目标文件，要写临时文件、`integrity_check` 通过后再原子改名；业务库和 DSH 会话库两个快照不在同一时点，恢复后可能有轻微错位，需接受并记录；密钥/配置文件不在数据库里，要单独备份；备份文件要限制访问；**恢复演练至少 1 次且记录结果**；否则“有备份”只是心理安慰。
- **节省**：约 **1 人天**（0.5–1.5 天）。

### 2.16 密钥配置

**结论：部分用。Node 内置 `--env-file`（或服务管理器注入环境变量）+ 启动时 Zod 校验；需要把密钥放进 Git 时再用 SOPS + age。不引 Infisical/Vault。**

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| Node 内置 `--env-file` + [dotenv](https://github.com/motdotla/dotenv)/[dotenvx](https://github.com/dotenvx/dotenvx) | Node 内置；dotenv BSD-2-Clause（约 2.06 万 star；推送 2026-11-09；npm 18.0.10）；dotenvx BSD-3-Clause（约 5,900 star；推送 2026-12-24；npm 2.38.2） | **选内置/env 文件**。dotenv 仅在需要兼容旧启动方式时用；dotenvx 的加密 env 可选，不必须 |
| [SOPS](https://github.com/getsops/sops) + [age](https://github.com/FiloSottile/age) | SOPS MPL-2.0（约 2.4 万 star；推送 2026-12-26）；age BSD-3-Clause（约 2.5 万 star；推送 2026-12-01） | 后置。若企业要求“密钥随代码仓库受控流转”，这套比自建加密可靠 |
| [Infisical](https://github.com/Infisical/infisical) | 核心 MIT + `ee/` 企业许可；约 3.45 万 star；最近推送 2026-12-25 | 不用。一个密钥平台服务，10 人试点多一套要运维、要备份的系统 |

- **收益**：环境变量/受控文件足够，启动时用 Zod 校验“缺哪个、格式对不对”，失败即退出；省 0.5–1 天。
- **成本（接入 + 维护）**：约 0.5–1 天写配置模块、样例文件、权限脚本、轮换说明。
- **风险**：启动子进程（尤其 DSH）时**只传需要的环境变量**，别让模型运行时继承数据库/会话密钥；日志要脱敏；`.env` 用 0600（Linux）或收紧 ACL（Windows），不进仓库，`.env.example` 只放键名；模型 API Key 与业务库密钥分开；轮换流程要写下来；备份里不含密钥，丢失后要能重建。
- **节省**：约 **0.5 人天**（0.5–1 天）。

### 2.17 MCP server 的 SDK（重点：`@modelcontextprotocol/sdk` 已不是首选）

**结论：用官方 v2：`@modelcontextprotocol/server` 2.x + `@modelcontextprotocol/fastify` 2.x（+ `@modelcontextprotocol/node`），Apache-2.0。不要用旧的 `@modelcontextprotocol/sdk`。**

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| 官方 v2：[`@modelcontextprotocol/server`](https://www.npmjs.com/package/@modelcontextprotocol/server) 2.6.0 + [`@modelcontextprotocol/fastify`](https://www.npmjs.com/package/@modelcontextprotocol/fastify) 2.0.1 + `@modelcontextprotocol/node` | Apache-2.0；Node ≥20；要求 Zod ^4.2；SDK 仓库约 1.4 万 star、最近推送 2026-12-24；README：新贡献 Apache-2.0，既有代码 MIT | **选它**。实现 2026-07-28 协议；官方 Fastify 适配（`createMcpFastifyApp` / `createMcpHandler`），自带 Host/Origin 的 DNS rebinding 防护；与本机 DSH 的 v2 客户端同代 |
| 官方 v1：[`@modelcontextprotocol/sdk`](https://www.npmjs.com/package/@modelcontextprotocol/sdk) 1.32.3 | MIT；v1.x 分支；README：v2 于 2026-07-27 发布后，v1 至少再维护 6 个月（按此推算至少到 2027-01-27）；主分支已是 v2 | **不再用于新项目**。只在 DSH 兼容性冒烟失败、确认只能走旧协议时临时使用；起在维护窗口只剩约 1 个月的旧线上不划算 |
| [FastMCP（TypeScript）](https://www.npmjs.com/package/fastmcp) `fastmcp` 4.30.43 | MIT；第三方社区封装；npm 有持续版本；仓库活跃度本次未核实 | 不用。官方 v2 已带 Fastify 适配，少一层依赖和版本风险 |

**为什么换 v2（已核实的事实）**

> 2026-12-26 实测：用 `@modelcontextprotocol/server@2.6.0` + `@modelcontextprotocol/fastify@2.0.1` + `@modelcontextprotocol/node@2.1.3` 起 `/mcp`，DSH 0.4.0-alpha.2 能 discovery 到 `mcp__ontology__ontology_query` 并 tools/call 成功（session `session-a1adbc3ccca14f9b98f1cb9017f9eade`）。旧 v1 SDK 也试过能跑（回退），但按本表选 v2。

- 本机安装的 DSH 版本是 **0.4.0-alpha.2**；其 `@deepseek-ai/dsh-mcp-client` 的依赖里写着 `@modelcontextprotocol/client` **2.2.0**、`@modelcontextprotocol/core` 2.2.0、`zod` 4.6.6。DSH 的 MCP 客户端 README 说明：官方 SDK 会优先协商 **2026-07-28** 协议，不可用时回退到受支持的旧版本。
- v2 的 2026-07-28 协议是“每请求”模型，没有 `Mcp-Session-Id`；v2 SDK 的 `createMcpHandler` 默认每次请求新建一个 `McpServer`（无状态）。旧版 transport 的 session 行为只在 legacy 回退路径或旧服务端里出现。
- 我们的 MCP 服务只做 Streamable HTTP，不做 stdio；DSH 侧通过 profile 的 `headers.Authorization` 传每对话 Bearer token。

- **收益**：协议握手、Streamable HTTP、工具 schema 与参数校验、结构化错误、Fastify 挂载、DNS rebinding 防护都由官方 SDK 给；少写最容易出兼容问题的协议层，省 4–6 天。
- **成本（接入 + 维护）**：约 1–2 天接工具注册、鉴权、审计、错误处理；升级时跟随 v2 小版本，并在 DSH 升级后跑兼容性冒烟。
- **关键设计（必须照做）**：身份**只从 Bearer token 查库得到**，绝不从模型传的参数里拿；每对话/每用户发不透明随机 token，可随时吊销，有效期覆盖对话生命周期（DSH 的 headers 是静态的，别用短 JWT）；浏览器登录 Cookie 不复用到 MCP；反代后正确配置 `allowedHosts`；工具调用要快（DSH 默认单次超时 60 秒）；不挂 shell/文件/网络工具；提交候选等写操作要幂等并写审计；工具错误信息不回显 SQL/表结构/内部路径。
- **风险**：DSH 客户端 2.2.0 与我们 server 2.6.0 的协议版本差异要靠冒烟验证；DSH 不钉版本，未来升级可能改变握手或工具列表行为；旧协议回退与 session 行为需要专门用例；token 出现在 DSH profile 文件里，要保护文件权限并可轮换/吊销；Authorization 必须脱敏；`createMcpHandler` 的 per-request factory 模式意味着工具不能依赖进程内会话状态（业务状态放 SQLite）。
- **节省**：约 **5 人天**（4–6 天）。

### 2.18 工作流 / 审批编排（Temporal、Camunda 是否需要）

**结论：不需要。这期不引 Temporal、Camunda、Inngest、Restate；审批状态机 + outbox + 幂等 + 恢复扫描自己写。**

| 候选 | 许可证 / 活跃度（2026-12-26） | 判断 |
| --- | --- | --- |
| [Temporal](https://github.com/temporalio/temporal) | MIT；约 2.53 万 star；最近推送 2026-12-26；自托管要 Temporal 服务 + PostgreSQL 或 MySQL | 不用。持久执行能力强，但要独立集群与数据库，接入+运维约 5–10 天；把“批准→复验→执行→审计”拆到两个系统，增加一致性风险 |
| [Camunda 8](https://github.com/camunda/camunda) | Camunda License 1.0（源可用，非 OSI；README 说明 Zeebe/Operate/Tasklist 等核心为该许可，仅列出的部分 Apache-2.0）；约 4,400 star；最近推送 2026-12-26 | 不用。BPMN/DMN + Java/Spring 技术栈；许可不是标准开源；我们的审批流程短且要贴本体与 UI，BPMN 是杀鸡用牛刀 |
| [Inngest](https://github.com/inngest/inngest) | 自托管服务端 SSPL 1.0（仓库 LICENSE；带未来转 Apache-2.0 条款）；约 6,200 star；最近推送 2026-12-26；TS SDK `inngest` 为 Apache-2.0（npm 4.28.1） | 不用。SSPL 不适合作为核心依赖；为一个单进程 SQLite 审批状态机再引一个服务不划算 |

（Restate 也评估过：BSL 1.1 + 附加授权，约 4,900 star，活跃；同样不引。）

- **为什么不用**：试点的“审批”不是跨系统、挂几天的长流程。它就是：候选从 pending 到 approved/rejected/expired，批准时在**同一个 SQLite 事务**里复验最新数据、执行、改候选状态、写审计；提交后再通过 outbox 唤醒 DSH 会话。最关键的“事务 + 审计 + 权限”必须留在业务库里，外部引擎反而拆开它们。
- **收益（不引）**：少两个常驻组件与一个数据库；避免“业务库提交了、工作流引擎没推进”的双写问题；约省 5–10 天接入与运维。
- **成本**：自建状态机约 2–3 天（本来就是核心工作，不算额外成本）：显式状态、版本乐观锁、幂等键、outbox、启动/定时恢复扫描、批准后唤醒 DSH 的重试。
- **风险**：状态机不严谨会出现“执行了但候选没改”“重复执行”“卡在 executing”。必须用幂等键 + 同事务 + 恢复扫描 + 并发测试兜住；未来若出现真实跨系统多步骤（G10 之后，例如 ERP 建单 + 邮件 + 重试/补偿，或数天的外部等待），再评估 Temporal。
- **重新评估的触发条件**：需要跨系统多步骤且要补偿/重放；多级会签、金额阈值、SLA 升级等流程编排；多机多实例；外部动作可能挂起数小时到数天；或审计要求按流程历史重放。遇到这些再引，优先 Temporal（MIT）。
- **节省**：**0**（本就不该自己造工作流引擎；这项“节省”体现为**避免 5–10 天额外成本**，不计入 37 天）。

### 2.19 其他必要模块（小件）

#### 2.19.1 前端数据获取与路由

- **候选**：[TanStack Query](https://github.com/TanStack/query)（MIT；约 5.09 万 star；最近推送 2026-12-26；npm 5.108.10）；[React Router](https://github.com/remix-run/react-router)（MIT；约 5.67 万 star；最近推送 2026-12-25；npm 8.5.5）。
- **结论：用。** 服务端状态缓存、成功后刷新、失败重试、路由与权限跳转省 1–2 天；成本约 0.5–1 天；风险是缓存过期/鉴权状态不同步——权限判断永远以服务端为准，别把权限只放前端缓存。**节省约 1.5 天。**

#### 2.19.2 CSV 上传

- **候选**：[@fastify/multipart](https://github.com/fastify/fastify-multipart)（MIT；约 540 star；最近推送 2026-12-17；npm 10.1.10）。
- **结论：用。** 流式接收上传、限额与临时文件开箱，省 0.5–1 天；成本约 0.5 天。风险：必须设文件大小/字段数上限、临时文件清理、不信任文件名、限制类型；反向代理的文件大小上限同步设置。**节省约 0.5 天。**

#### 2.19.3 安全基线（响应头 / 限流 / CORS / Cookie）

- **候选**：[@fastify/helmet](https://github.com/fastify/fastify-helmet)（MIT；npm 13.2.1）；[@fastify/rate-limit](https://github.com/fastify/fastify-rate-limit)（MIT；npm 11.3.1）；[@fastify/cors](https://github.com/fastify/fastify-cors)（MIT；npm 11.4.3）；[@fastify/cookie](https://github.com/fastify/fastify-cookie)（MIT；npm 11.1.6）。均活跃（最近推送 2026-12-24 前后，仓库约 300–600 star）。
- **结论：用。** 省约 1 天；成本约 0.5 天。风险：CSP 要允许 Vite 产物；CORS 只放行自己的前端源，别 `*` + credentials；限流在反代后要正确配置 `trustProxy`，否则按代理 IP 限；登录、MCP、提交候选分别设更严的限流；CORS 不是访问控制。**节省约 1 天。**

#### 2.19.4 日期与时区

- **候选**：Luxon（MIT；约 1.65 万 star；最近推送 2026-08-09；npm 3.7.2）；date-fns（MIT；npm 4.4.0）+ @date-fns/tz（MIT；npm 1.5.0）；date-fns-tz（MIT；仓库最近推送 2024-12-31，更新偏慢，不作首选）。
- **结论：部分用。** 存 UTC 时间戳、显示固定 Asia/Shanghai；需要复杂日期运算时用 Luxon，或 date-fns + @date-fns/tz；用 Node 内置 `Intl` 也能做显示转换。成本约 0.5 天；风险：日期字符串和时区混用、审计时间与业务日期混淆、跨时区以后要重审；数据库统一存 UTC，展示层再转。**节省约 0.5 天。**

#### 2.19.5 审计的不可篡改

- **候选**：immudb（BSL 1.1，非 OSI；约 9,100 star；最近推送 2026-12-23；独立不可变数据库）——不用；其他没有找到“与业务同事务、可随本体查询”的即插即用开源。
- **结论：自建，不硬凑。** SQLite 追加表 + 禁止 UPDATE/DELETE 的触发器 + 哈希链（每条含前一条哈希）+ 每日快照哈希外置（另存/发邮件/写入只读文件）；与业务变更同事务。成本约 1–2 天（属于核心，不计入节省）。风险：有数据库写权限的人仍可重写历史，哈希链必须“外置锚点”才有可验证性；审计查询同样要按当前用户可见范围过滤；失败、驳回、撤销、过期、清空定义都必须留痕；**pino 日志不能替代审计**。**节省 0 天。**

## 3. 总表

| # | 模块 | 结论 | 试点选型 | 节省（人天，粗估） |
| --- | --- | --- | --- | --- |
| 2.1 | 登录与会话 | 用 | better-auth | 4 |
| 2.2 | 角色/权限判定 | 用（仅判定核心） | CASL；行级过滤转 SQL 自建 | 1.5 |
| 2.3 | Web 框架 | 用 | Fastify 5 | 2.5 |
| 2.4 | SQLite 访问与迁移 | 用 | Drizzle ORM + better-sqlite3 + drizzle-kit | 2 |
| 2.5 | UI 组件与数据表 | 用 | React + Vite + shadcn/ui + TanStack Table | 4 |
| 2.6 | 表单与校验 | 用 | react-hook-form + Zod | 2 |
| 2.7 | 后台任务/定时 | 部分用 | croner + 自建 SQLite 任务表/outbox | 1 |
| 2.8 | 日志与可观测 | 用（pino） | pino；OTel/Sentry 后置 | 1 |
| 2.9 | 测试/E2E | 用 | Vitest + Playwright；core 保留 node:test | 1.5 |
| 2.10 | CSV 解析与导入 | 用（解析） | csv-parse + iconv-lite；导入编排自建 | 1.5 |
| 2.11 | 邮件/IM 通知 | 不用（试点）；P1 部分用 | 试点 0；P1 选 Nodemailer 或 IM Webhook | 0（P1 另约 1.5） |
| 2.12 | Markdown 与前端安全 | 用 | react-markdown + remark-gfm + rehype-sanitize | 2.5 |
| 2.13 | API 层 | 用 | REST + Fastify + Zod + OpenAPI；tRPC 不用 | 2 |
| 2.14 | 部署与反代 | 用 | Caddy 或 nginx；systemd / WinSW | 1.5 |
| 2.15 | 备份 | 部分用 | SQLite 原生在线备份/VACUUM INTO；Litestream/restic 后置 | 1 |
| 2.16 | 密钥配置 | 部分用 | Node --env-file/环境变量 + Zod 启动校验；SOPS+age 后置 | 0.5 |
| 2.17 | MCP server SDK | 用 | 官方 v2：@modelcontextprotocol/server + @modelcontextprotocol/fastify；不用旧 sdk | 5 |
| 2.18 | 工作流/审批编排 | 不用（外部引擎） | 自建状态机 + outbox；不引 Temporal/Camunda | 0（避免 5–10 天接入） |
| 2.19.1 | 前端数据获取与路由 | 用 | TanStack Query + React Router | 1.5 |
| 2.19.2 | CSV 上传 | 用 | @fastify/multipart | 0.5 |
| 2.19.3 | 安全基线 | 用 | helmet + rate-limit + cors + cookie | 1 |
| 2.19.4 | 日期与时区 | 部分用 | Luxon 或 date-fns + @date-fns/tz | 0.5 |
| 2.19.5 | 审计不可篡改 | 自建 | 追加表 + 触发器 + 哈希链；无合适开源 | 0 |
| **合计** | **试点阶段** | | | **约 37（区间约 33–42）** |

> 说明：① 合计不是简单把每项当独立工时，存在重叠（Fastify、API、安全基线共用一套 HTTP 基础），只是用于判断“哪些值得复用”；② 不含 P1 通知约 1.5 天；③ 工作流若引入还要另加 5–10 天接入与持续运维；④ 导入编排、权限管理、审批、审计、DSH 适配、本体迁移这些“自建大头”本来就在 ARCH-WEB 的 6–8 周里，节省天数不会把它们变没。

## 4. 五条总原则

1. **业务主干自建，外围通用件用成熟库。** 登录方式、HTTP 框架、SQLite 访问、UI 控件、表单/校验、CSV/Markdown 解析、MCP 协议这些“每家公司都长一样”的活，买现成；本体、权限数据、行级过滤、审批、审计、导入业务、“谁在什么时候对哪条订单做了什么”这些差异化的活，自己写。**不要为了省 UI 或登录把整个后台套件（Supabase/Directus/Odoo 等）搬进来**——会把本体和审批塞进别人的模型里。
2. **只选许可证干净、可替换的依赖，并提前留退路。** 核心链路只用 MIT / Apache-2.0 / BSD / ISC；AGPL、BSL、SSPL、源可用、混合商业许可不进核心。每层都要能换：DSH 交互收在 adapter；MCP 服务收在 adapter；ORM 查询收在仓储层；权限判定若 CASL 映射别扭就换 200–300 行自建判定；登录若以后要换企业 IdP，有 SSO 插件和用户表做缓冲。**锁版本、记录升级、保留回滚。**
3. **安全和正确性不外包，复用只省“写”的时间，不省“证明它对”的时间。** 权限只取交集、禁止自批、定义审批管理员门禁、批准时复验、幂等键、审计同事务且只追加、MCP token 只认库里的对话令牌、Markdown 不执行原始 HTML、管理员 impersonate 关闭——这些都要有回归测试。任何库都只能帮你少写代码，不能替你承担“0 次越权批准、0 条解释不了的写入差异、0 条丢失审计”的验收责任。
4. **不为 ≤10 人的试点提前引入独立服务。** 不引 Redis、PostgreSQL、Temporal/Camunda、通知中台、密钥平台、Kubernetes。SQLite 单机、单写进程、进程内调度 + 任务表就能跑；出现明确触发条件（多机/高并发写、跨系统长流程、外部动作补偿、审计重放、异地容灾）再升级，且升级前用备份和迁移演练兜底。
5. **版本跟升级靠“可验证”，不靠“祈祷”。** DSH 不钉版本，但我们的依赖要钉版本；升级 DSH、MCP SDK、better-auth、Drizzle 迁移后跑同一套兼容性冒烟（启动→建会话→收事件→MCP 调工具→写库→重启恢复）；CI 用最新 DSH 跑冒烟，失败就停在上一个验证过的版本并说明原因。**MCP 这一项要按 v2 规划**，别再让新代码起在 v1 旧线上。

## 5. 2–3 天技术验证必须覆盖的点

这份评估有几个结论需要“跑一遍”才算数，建议按优先级验证：

1. **MCP v2 ↔ DSH 0.4.0-alpha.2**（基础握手/工具调用已于 2026-12-26 实测通过，见 SPIKE；token 吊销、超时等项未测）：用 `@modelcontextprotocol/server` + `@modelcontextprotocol/fastify` 起 `/mcp`，在 DSH 的 profile 里用 `streamable-http` + `Authorization: Bearer` 连上；验证 2026-07-28 握手、`tools/list`、带 token 的 `tools/call`、token 吊销后 401、调用超时（60s）、本地 `allowedHosts` 配置；确认 DSH 能发现工具。若这一步不通，先判断是 v2 版本/协议问题还是配置问题；**不要直接退回 v1 了事**。
2. **登录与权限**：better-auth 在 Fastify 5 + Drizzle/SQLite 上登录/登出/会话；关闭 impersonate；管理员改角色、用户不能自改；CASL 判定 + 行级过滤只取交集；自批拦截；定义审批管理员门禁；MCP 路径与 REST 路径同一门禁。
3. **事务与并发**：两个主管并发批准同一实例的两份候选——一个成功、另一个因版本冲突被拒；批准时数据已变则复验失败；崩溃后 executing 状态可恢复；重复请求由幂等键挡住；失败/驳回/过期/撤销都留审计。
4. **备份恢复**：业务库 + DSH 会话库各做快照、校验、恢复；记录恢复演练结果；“清空数据”不删审计。
5. **前端安全与解析**：Markdown 的 XSS 用例、外链图片拦截；GBK/GB18030 + BOM 的 CSV、错误行号报告、可重复 upsert、来源批次可查。
6. **许可证清单**：把最终 `package.json` 跑一遍依赖许可清单，确认没有 AGPL/BSL/SSPL/源可用/商业许可混入核心链路；记录所选版本与许可证。

## 6. 核实来源与未决项

**一手来源（均于 2026-12-26 查询）**

- 内部：[ARCH-WEB.md](./ARCH-WEB.md)、[PRD-003](./PRD-003.md)、[差距清单](../../prd/003-real-environment/gap-analysis.md)。
- 登录：[better-auth Fastify 集成](https://better-auth.com/docs/integrations/fastify)、[Admin 插件](https://better-auth.com/docs/plugins/admin)（含 impersonate）、[SSO 插件](https://better-auth.com/docs/plugins/sso)、[Email/Password](https://better-auth.com/docs/authentication/email-password)、[Email 概念](https://better-auth.com/docs/concepts/email)；GitHub 仓库元数据与 npm registry。
- MCP：官方 [TypeScript SDK README](https://github.com/modelcontextprotocol/typescript-sdk)、[Fastify 接入](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/serving/fastify.md)、[鉴权](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/serving/authorization.md)、[协议版本](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/protocol-versions.md)、[session/state 说明](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/serving/sessions-state-scaling.md)、npm 包元数据；**本机安装的 DSH 0.4.0-alpha.2 的 `@deepseek-ai/dsh-mcp-client` 包清单与 README**（v2 客户端 2.2.0、协议协商说明）。
- 数据库：[Drizzle SQLite 文档](https://orm.drizzle.team/docs/get-started-sqlite)、[Kysely 迁移文档](https://kysely.dev/docs/migrations)、[SQLite backup API](https://www.sqlite.org/backup.html)、[VACUUM INTO](https://www.sqlite.org/lang_vacuum.html)、[Litestream README](https://github.com/benbjohnson/litestream)、better-sqlite3 README。
- 任务/工作流：[Temporal 小规模自托管文档](https://docs.temporal.io/self-hosted-guide/small-deployment)、[Camunda README / 许可证](https://github.com/camunda/camunda)、[Inngest LICENSE](https://github.com/inngest/inngest/blob/main/LICENSE.md)、[Restate LICENSE](https://github.com/restatedev/restate/blob/main/LICENSE)。
- 其他：[Auth.js 官网](https://authjs.dev/)、[Sentry 许可说明](https://open.sentry.io/licensing/)、[SQLite 备份文档](https://www.sqlite.org/backup.html)、[Node CLI `--env-file`](https://nodejs.org/api/cli.html#--env-fileconfig)、[csv-parse encoding 选项](https://csv.js.org/parse/options/encoding/)、[react-markdown README](https://github.com/remarkjs/react-markdown)；GitHub API 仓库元数据与 npm registry 版本/许可证（用于表中 star、最近推送、当前版本）。

**未完全核实 / 需要在验证里确认的点（不要当成定论）**

- `@modelcontextprotocol/server` v2 与本机 DSH 0.4.0-alpha.2（客户端 2.2.0）的实际互通性：按协议文档与 DSH 说明应当兼容，**必须实测**握手/工具调用/重连；若 DSH 客户端未开自动协商或只走 legacy，需按实际行为调整。
- 官方 v1 的维护截止：按 README “v2 发布后至少 6 个月” 推算为至少 2027-01-27，**不是官方承诺的具体 EOL 日期**。
- Auth.js v5 的“beta / 维护模式”来自社区资料与仓库最后推送时间，未找到官方正式公告；不影响“试点选 better-auth”的结论。
- FastMCP（TS）的仓库活跃度未深入核实；IM 厂商 Webhook 的频率限制与具体字段未逐家核实；`date-fns` 仓库最近推送未单独核实（npm 版本 4.4.0 为当前版本）。
- Web 主机操作系统（Linux/Windows）与企业内网 HTTPS 方案未定；这会影响反向代理、进程守护（systemd/WinSW）和 Cookie 配置。
- 所有候选的**传递依赖**许可证未逐一审查；上线前应跑一次自动化依赖许可证扫描。
- “节省 37 人天”是相对全自建的毛估，误差按 ±40–50% 看；不能作为承诺或排期依据。

