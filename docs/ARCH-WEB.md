# 独立 Web 服务技术路线：DSH Agent 运行时 + SQLite（v2，2026-12-26 修订）

| 项目 | 内容 |
| --- | --- |
| 状态 | 待确认（2026-12-26） |
| 对应 | PRD-003 运行形态：独立 Web 服务（2026-12-26 已定） |
| 本次修订 | 按反馈改：① DSH 不钉版本、按服务接入并能跟升级；② 权限的复用评估（CASL / better-auth / Casbin / OpenFGA 等） |
| 技术验证 | 已通过：见 [SPIKE-DSH-SDK.md](./SPIKE-DSH-SDK.md)（SDK 会话、事件流、MCP 工具、SQLite 持久化与 resume） |

## 0. 结论

**路线：我们的 Web 服务做壳，DSH 做 Agent 运行时，SQLite 做唯一数据库。**

- **继承 DSH**：agent loop、上下文组装与自动压缩、会话持久化与续聊、工具调用、模型接入。只通过它的**公开服务边界**接入（SDK 协议 + MCP + 配置），不在仓库里 import 它的内部代码，也不往里塞插件。
- **自己建**：账号 / 角色 / 权限、本体与数据、候选 / 审批 / 审计、数据接入、Web 界面。这些是差异化和真实环境的必需，DSH 没有现成的。
- **不拿 DSH Web 界面当底座**：它只有一个「owner」访问令牌，没有按人账号和角色；团队共用会串权限。DSH 只做 Agent 引擎，前端是我们自己的。
- **SQLite**：业务库 + DSH 会话库，两个文件同机、同备份。单机团队（≤10 人试点）够用；多机高可用再换数据库。
- **不钉 DSH 版本**：DSH 独立安装、独立升级。我们的接入收在一个 adapter 里；升级前跑一遍「兼容性冒烟」，能跟得上；不适配就停在那里并说明，不会把业务搞崩。
- **复用为主**：DSH（SDK + MCP）、Fastify、Drizzle + better-sqlite3、better-auth、CASL（权限判定）、React + Vite + shadcn/ui。**自建**：本体引擎、行级过滤到 SQL 的转换、权限管理界面、审批、审计、数据接入。
- **成本大头不是界面**：是「DSH 接入」和「权限 / 事务 / 审计的重做」。粗估 6–8 周（1 个熟手 + AI 辅助，部分可并行）做到可试点的内网版本；先做 2–3 天技术验证。

## 1. 分工：谁管什么

| 层 | 我们做（系统 of record） | DSH 做（Agent 运行时） |
| --- | --- | --- |
| 用户 | 账号、登录、角色、权限、审计到人 | 不感知 |
| 数据 | 本体定义、对象实例、候选、审计、导入批次 | 不存业务数据 |
| 对话 | 会话列表、消息流、审批后续跑、消息展示 | agent loop、上下文构建、自动压缩、工具调用 |
| 工具 | 本体查询 / 提交候选 / 查审计 的业务语义与权限 | 工具注册、调用、结果回传、错误处理 |
| 模型 | 配哪个模型 | 模型适配器、重试、token 计量 |
| 记忆 | 业务事实永远以本体与审计为准 | 会话日志、断点续聊、会话检索（可选） |

流程：

```
浏览器（员工）
   │ 登录 cookie / HTTPS
   ▼
我们的 Web 服务（Fastify · Node 24）
   ├─ 账号 · 角色 · 权限（better-auth + CASL）
   ├─ 本体：对象 / 属性 / 关系 / 动作 · 校验
   ├─ 候选队列 · 审批 · 执行 · 三层审计
   ├─ 数据接入：CSV 快照 → SQLite
   ├─ MCP server（/mcp）：本体工具，按对话 token 认人
   └─ 对话网关：会话归属 · 流式事件 · 审批后唤醒
          │  stdio JSON-RPC（DSH SDK 协议）
          ▼
   DSH Agent 运行时（独立安装的 dsh · sdk-preset + 本体预设）
   ├─ agent loop · 上下文压缩 · 会话持久化（SQLite）
   ├─ MCP 客户端 → 连我们的 /mcp 拿本体工具
   └─ DeepSeek 模型

数据：app.sqlite（业务） + DSH 会话 SQLite（DSH 自己管）
```

一次工具调用：

```
模型想查订单
  → DSH 的 MCP 客户端调用 mcp__ontology__ontology_query
  → 请求带对话的 Bearer token
  → 我们由 token 找到登录用户 → 按他的角色做行级/列级过滤
  → 查 SQLite → 返回 → 模型
```

审批与续跑：

```
模型提交候选 → 我们写 candidates（pending）→ 返回「已提交，到工作台审核」
员工在工作台批准 → 复验最新数据 → 同一事务：执行 + 候选状态 + 审计
  → 对话网关向那个 DSH 会话发一条 prompt → agent 醒来、继续汇报
```

## 2. 为什么不用 DSH Web 当底座

- DSH Web 的登录是**一个 owner 的令牌**：远程连接（二维码、登录链接、配对）都是「另一个浏览器登进同一个 owner」。没有「A 是业务员、B 是财务」这种账号与角色。
- 会话不做按人隔离；界面插件紧绑 DSH 前端与它的 API。我们的权限、审核队列、本体视图仍要另外写。
- 结论：**DSH Web 不能当产品的壳**。能把 DSH 能力带出来的方式，是它的 SDK 运行时（下面）。

> 备选（不是目标形态）：DSH 桌面端继续当员工的对话入口，我们只做 Web 工作台（共享 SQLite）。省一周，但每人要装桌面端；不满足「团队共用一套服务」。只在 SDK 验证失败时考虑。

## 3. 怎么继承 DSH：SDK 运行时 + MCP

### 3.1 继承下来的东西

| 能力 | DSH 现成 | 怎么用 |
| --- | --- | --- |
| Agent loop、流式、多轮 | 有 | SDK 的 session 驱动 |
| 上下文组装 | system prompt、工具描述、时间/时区、AGENTS.md 指令 | 预设里配置，不用自己拼 |
| 自动压缩 | compaction-basic：自动摘要、溢出恢复、/compact | 开箱（预设里启用） |
| 会话持久化、续聊 | session-persistence（可用 SQLite） | 断线 / 重启后按 sessionId 恢复 |
| 跨会话检索 | session search（SQLite FTS5，可选） | 先不默认开；开时按用户隔离 cwd |
| 工具 | MCP 客户端、tool registry、并行调用、结果回传、skills | 我们的工具用 **MCP server** 提供 |
| 模型 | DeepSeek 适配器，可换 provider | SDK initialize 时选 |
| 子代理、goal、todo、plan | 有（可选） | 需要时再在预设里加，不默认给 |

**说清楚「记忆」**：DSH 有的是**会话记忆**（完整日志 + 压缩 + 续聊 + 可选的跨会话检索）。它没有「自动提炼事实、永久记住用户画像」那种长期记忆模块。业务上真正该「记住」的事实是本体里的数据与审计，不靠模型记忆。以后若要跨会话自动回忆某客户的事，是在会话检索上另做，不在这次范围。

**说清楚「工具」**：只把本体工具放进这个 agent 的预设；不把 shell、文件、网络这类通用工具带进来（PRD-003 G2）。DSH 的能力是「按预设给 agent 配工具」，不是全给。

### 3.2 三个公开接口，不做代码级绑定

把 DSH 当成独立安装、独立升级的运行时服务；我们的仓库不 import 它的内部包，也不往里写插件。

| 接口 | 用来做什么 | 为什么能跟升级 |
| --- | --- | --- |
| **DSH SDK 协议**（stdio JSON-RPC） | 起会话、发消息、收事件流、恢复会话 | 官方对外的编程接口，有协议文档与类型 |
| **MCP**（Streamable HTTP） | 把本体工具给 agent 用 | 标准协议；DSH 自带 MCP 客户端 |
| **配置 / 预设**（profile patch、skill 文件） | persona、模型、启用 compaction、本体操作手册 | 官方配置面；只改配置，不改源码 |

**建议不做 DSH host 插件**：上一版方案要把本体工具重写成 0.4 版 host 插件，绑的是 DSH 内部 API，DSH 一升级就得跟着改。改成 MCP 后，换的是 DSH 的标准能力，普通升级不碰我们的工具代码。

- 启动：我们的服务起 `dsh --profile sdk-preset`（独立 DSH_HOME），说 SDK 协议：initialize → session/query → session.event / session.status 流给浏览器；session/resume 续聊。
- 工具：我们的 Web 服务同时暴露一个 MCP 端点（/mcp）。为每个对话起 DSH 子进程时，在它的 profile 里配一个 MCP server 指向 /mcp，带一个只属于这个对话 + 用户的临时 Bearer token。DSH 的 MCP 客户端连上来列工具、调工具。
  - 工具：ontology_query、ontology_submit_candidate、ontology_propose_definition、ontology_read_definition、ontology_query_audit。
  - 身份从 token 得到（服务端查），**不从模型参数里拿**。模型自称不了别人。
  - 原来工具描述与业务文案照搬；不再做 DSH host 插件。
- 上下文/人格：一个精简的「本体」agent preset（或 profile 配置）——persona、时间上下文、compaction-basic；操作手册用 DSH 的 skill 文件。不要 shell/文件/网络工具。
- 审批：我们自己的候选审批不走 DSH 的 approval（那是给它的工具许可用的）。
- 审批后唤醒：工作台批准后，向那个 DSH 会话发一条 prompt；它在 DSH 会话里是一条 user 消息，我们自己的界面把它显示成系统提示。
- 运行方式：**每个活跃对话一个 DSH SDK 子进程**，空闲退出，下一条按 sessionId resume。原因：SDK 没有「关单个会话」的接口，会话 agent 会一直活到进程退出；一进程挂全部人会把上下文和状态混在一起，也不隔离用户。

### 3.3 不钉版本，怎么跟上 DSH 更新

DSH 更新快，我们**不钉某个版本**、也不 fork 它的代码。做法是把「版本差异」关在一个地方，并有检查兜底：

1. **只依赖上面三个公开接口**。不 import `@deepseek-ai/dsh` 的内部模块，不读它的私有文件，不往它里面塞插件。升级更换的还是 DSH 自己。
2. **所有 DSH 交互集中在一个 adapter**（一个目录，例如 `infra/dsh/`）。业务代码只调我们自己的接口；DSH 协议改了只改这里。
3. **启动前兼容性冒烟**（服务启动或切换 DSH 版本时）：启动 DSH 运行时 → initialize → 建会话 → 发一条测试 prompt → 收事件流 → 通过 MCP 调一个工具 → 停掉后按 sessionId 恢复。全过才算可用；失败就明确报「当前 DSH 版本不兼容」，说明卡在哪一步，不拿坏状态服务用户。
4. **跟升级的节奏**：CI 用最新 DSH 跑同一套冒烟；通过了就换，不通过就在 adapter 上修。记录「最近验证过的 DSH 版本」，是记录不是锁。
5. **回滚**：DSH 是独立安装，版本可切回上一个；升级前备份 DSH 会话 SQLite。业务数据都在 app.sqlite，不受 DSH 版本影响。
6. **要盯的兼容点**：SDK 的 initialize / session/query / session.event / session.status / session/resume 的字段；MCP 握手；preset / profile 配置的字段名。这些都在 adapter 与冒烟里锁住。

### 3.4 已知限制（来自 DSH 0.4 文档）

- SDK 协议没有「按会话关闭」「取消单条 prompt」，也没有「一条 prompt 的结果」回调（只有入队回执）；要用 session/wait 和事件流自己算对话状态。
- stdio 的 stdout 只能走 JSON-RPC，日志只能走 stderr。
- 模型凭据：桌面端用的是 DeepSeek 账号；独立服务需要自己的 API Key（环境变量或管理员设置里配）。
- DSH 默认 profile 带很多工具和技能；我们只挂自己的精简预设，别继承默认的工具面。
- DSH 的会话检索默认不开启；要开需配置并按用户隔离 cwd，避免跨用户搜到别人的会话。

### 3.5 如果 SDK 走不通（备选）

1. `dsh --profile headless --json`：一条任务一个进程，带 `--session-id` 续聊。能跑，但做不到对话流式，每次启动慢；只作后备。
2. 只用 DSH 的「会话持久化 + 压缩」包，自己写一个最小 agent loop。工作量大、风险高，不作为首选。

## 4. SQLite 方案

- **两个库文件**：`data/app.sqlite`（我们的业务）和 DSH 会话库（DSH 的 session-persistence-sqlite，`sessions.sqlite`）。DSH 的库归 DSH 管，不手改它的表；两个文件同目录、同备份。
- 打开方式：WAL、foreign_keys、busy_timeout。**应用写入只有一个进程**（我们的 Web 服务）；DSH 子进程不直接写业务库，只经我们的接口。
- 事务：批准 → 复验 → 执行 → 候选状态 → 审计，全在一个 SQLite 事务里；实例带 version 列做乐观锁（数据变过就拒，让用户重新确认）；幂等键防重复执行。
- 迁移：Drizzle 的 migration；启动时检查 schema 版本。
- 备份：每天 `VACUUM INTO` 一份快照，保留 N 天；导入或迁移前加一份；至少做过一次恢复演练。
- 为什么够：试点 ≤10 人、单机、写频率低（人来审批，不是机器刷）；SQLite 事务 + WAL 足够。什么时候换 Postgres：多机/高可用、> 20–30 个并发写者、或数据量/查询压力上来时；数据访问层先隔离好。

## 5. 权限：能借什么，必须自建什么

权限分四块。前面两块能直接借；后两块和「本体」长在一起，要自建。

| 块 | 要做什么 | 现成的 | 结论 |
| --- | --- | --- | --- |
| A 登录 | 账号、密码、登录会话 cookie、找回 | **better-auth** | 用 |
| B 角色分配 / 操作级授权 | 用户→角色；谁可以管本体、清空、看审计 | better-auth 的 admin / access-control 插件 + 一点自己的规则 | 用一半 |
| C 业务授权判定 | 角色能看哪些对象、哪些字段；能不能批这个动作；条件 | **CASL（@casl/ability）** | 用，做判定核心 |
| D 行级条件怎样变成 SQL | 「业务员只看自己名下的客户」要变成查询条件 | 没有现成合适的 | 自建（CASL 给条件，转 SQL 是我们写的） |
| E 权限管理界面 + 和本体绑定 | 管理员配角色、对象/字段/动作、行条件；本体动态变化 | 没有 | 自建 |

候选项目的评估：

- **better-auth**：登录 + 角色 / 权限串 + 管理插件，成熟、有 Drizzle 适配。把做 A、B 的 1–2 周省下来。角色仍然是我们的：sales / manager / finance / 本体管理员，权限细到「动作」「对象」时，还是我们自己的表。**用**。
- **CASL（@casl/ability）**：主流 JS 授权库。能表达「能对某类对象做某动作，需满足某条件，且只能读某几个字段」；`can()` 做判定，`accessibleBy()` 给列表过滤条件。和我们的「角色 → 对象 / 字段 / 动作 / 行条件」结构对得上；我们把它当判定核心，写一段从角色授权构造 ability 的代码。**用**（如果技术验证时发现映射别扭，改成 200–300 行的自建判定，不硬上）。它没有 Drizzle 官方适配：给 Drizzle 条件对象的一小段翻译是我们的活。
- **Casbin**：很成熟的 RBAC / ABAC 库。但它要学它自己的模型与策略语法；而且官方文档明说「没有 query planner，列表过滤要应用自己构造」。我们的核心恰恰是行级过滤 → SQL。多学一套策略 DSL，换不到关键能力。**不用**。
- **OpenFGA / SpiceDB / Permify（Zanzibar 系）/ Cerbos / OPA**：真正的通用授权引擎，适合很多应用共享授权、资源关系复杂、有组织/租户。对我们只是再起一个服务 + 一套数据；我们只有 3 个业务角色 + 1 个管理员，授权是「角色→对象/动作」的平面表，行条件要自己转。**这期不用**，以后多租户/多组织再看。
- **Odoo 的 record rules / 字段组**：思路可以直接抄——「记录规则 = 条件过滤」「字段组 = 字段可见性」。代码是 Python 大系统里的，且它的安全模型和我们的本体不是一回事。**借模型，不借代码**。

所以不是「整块自建」，也不是「引一个权限平台」。是 **better-auth 管登录和角色，CASL 管「能不能」，我们自建「本体权限数据的存法、条件转 SQL、管理界面和每条查询都过权限」**。真正花时间的不是 `can()` 那行代码，而是：
- 用户能改自己的角色吗、能批自己提交的候选吗（**不能**）；
- 查询过滤会不会被查询参数覆盖（上次查出来的那个口子：永远只允许取交集）；
- 本体审核只有管理员、agent 不能审批；
- 每条查询 / 每个动作 / 每个字段真有门禁，并有回归测试。

## 6. 复用 vs 自建总表

| 能力 | 现成可选 | 收益 | 成本 / 风险 | 结论 |
| --- | --- | --- | --- | --- |
| Agent 运行时（loop/上下文/压缩/会话/工具） | DSH SDK（sdk-preset）+ MCP | 最大头，不重做 | 接 SDK、跟升级；用适配层兜 | **用** |
| 会话存储 | dsh-session-persistence-sqlite | 现成 SQLite、可恢复 | 与业务库分开 | **用** |
| Web 框架 | Fastify | 成熟、插件齐（cookie、限流、SSE） | 小 | **用** |
| SQLite 访问 / 迁移 | better-sqlite3 + Drizzle ORM | 事务、类型、迁移 | 学习量小 | **用** |
| 登录 / 角色 | better-auth | 省掉密码、会话、cookie 这些易写错的活 | 1 天接入 | **用** |
| 权限判定 | CASL | 条件、字段级、动作级判定 | 接 Drizzle 条件需自写一小段 | **用** |
| 权限数据 / 行级过滤 SQL / 管理界面 | 没有匹配的现成 | — | 自建 | **自建** |
| UI 组件 | React + Vite + shadcn/ui | 可控、可长期维护 | 自己拼页面 | **用** |
| 流式推送 | Fastify SSE | 简单，够用 | 断线重连要自己写 | 自建 |
| 本体引擎 | 复用现有 core 的校验/计算纯函数 | 已有 | 存储从 JSONL 改 SQLite | **改造** |
| 审批、审计 | 无匹配现成 | 差异化 | 自己写 | **自建** |
| 数据接入 | CSV 解析库（小） | | 映射、报告、upsert 是本体的，自己写 | **自建** |
| 后台任务/定时 | 进程内定时 + SQLite 任务表（或 croner） | 不引入 Redis | | **自建** |
| 日志 / 校验 | pino + zod | 成熟 | | **用** |
| 部署 | 一台服务器 + Caddy/nginx 反代；可选 Docker | | | **用现成** |

**不采用（评估过）**：

- **Open WebUI / LibreChat / Dify**：它们自带 agent 运行时、账号、会话库和一套产品模型；换掉它们的 agent 用我们的 DSH 不省事，不换就等于不用 DSH。我们的本体 / 审批 / 审计是核心，塞不进去。
- **LangChain / LangGraph**：会把 DSH 的上下文、压缩、工具重新做一遍，和「继承 DSH」相反。
- **Supabase / Directus 等后台套件**：要 SQLite；且我们的本体不是普通 CRUD。为一个用户管理页引整套不划算。
- **通用授权引擎**（OpenFGA / Casbin / OPA 等）：见第 5 节，这期不划算。

## 7. 成本与节奏（粗估，1 个熟手 + AI 辅助）

| 阶段 | 内容 | 估 |
| --- | --- | --- |
| 0 技术验证 | SDK 启动、建会话、收事件流、MCP 调本体工具、会话写 SQLite、重启 resume、兼容性冒烟原型 | 2–3 天 |
| 1 基座 | 新服务骨架、SQLite schema/迁移、better-auth 登录、用户→角色、CASL 接入、权限门禁修复、禁自批 | 1–1.5 周 |
| 2 本体引擎上 SQLite | 事务、并发版本、审批复验、参数/引用校验、过期、审计 | 1.5–2 周 |
| 3 数据接入 | CSV 快照：批次、映射、逐行报告、upsert、来源追溯 | 1 周 |
| 4 DSH 对话 | SDK adapter、流式、会话列表、MCP 工具、审批后续跑、兼容性冒烟 | 1.5–2 周 |
| 5 Web 界面 | 登录、对话、审核队列、待批定义、本体、数据、审计、管理 | 1.5–2 周 |
| 6 上线准备 | 常驻服务器、健康检查、日志、备份恢复、E2E | 3–5 天 |
| 合计 | | **约 6–8 周**（可内网试点；阶段间可并行） |

这是粗估，不是承诺；2–3 天技术验证后按实际情况再核。试点企业的数据 / 资源配合另计。

## 8. 需要你确认的

1. 这条路线：**我们的 Web 服务 + DSH 服务端 Runtime（SDK + MCP，不钉版本）+ SQLite**；DSH Web 界面不用。
2. 权限：**better-auth（登录/角色）+ CASL（权限判定）+ 自建本体权限和行级过滤**。不是引一个权限平台。
3. 先做 **2–3 天技术验证**（SDK 跑通 + 升级冒烟；MCP 调工具）再写正式实施计划、动大工程。
4. 试点用服务端可用的 DeepSeek API Key（或你定其他模型渠道）。
5. 其余按 PRD-003 的第一轮试点范围：1 家企业、≤10 人、1 条流程、只开 internal-write 动作、不碰钱。

## 9. M1 代码位置（2026-12-26）

M1 = 身份、角色/权限、SQLite 本体库、本体/数据 API、最小 Web 界面。下一轮（M2）再做候选/审批/审计。

| 位置 | 责任 |
| --- | --- |
| `apps/server/src/app.ts` | Fastify 装配：health + auth 路由 + 各接口；`webDist` 存在时 register @fastify/static 托管构建产物 |
| `apps/server/src/auth.ts`、`src/auth/*` | better-auth 实例、登录路由、requireUser、requireAdmin、角色常量/读取 |
| `apps/server/src/permissions/ability.ts` | 由角色 grants 构建 CASL ability；可访问对象、可见字段、行条件 |
| `apps/server/src/permissions/row-filter.ts` | 行条件 + 用户 filter → 参数化 SQL 谓词；只能 AND，验证表达式 |
| `apps/server/src/ontology/repository.ts` | 读取/写入本体版本（ontology JSON） |
| `apps/server/src/routes/*` | `/api/me`、`/api/admin/users`、`/api/ontology`、`/api/data/:objectType` |
| `apps/server/src/db/*` | Drizzle schema、better-sqlite3 客户端、幂等迁移、dev seed |
| `apps/server/test/*` | 35 个单测/集成测试（schema、auth、roles、permission、data-api、seed、grants-robust、static） |
| `apps/web` | React 19 + Vite 最小界面：登录 → 本体对象列表 → 数据表；admin 用户列表 |
| `apps/web/tests/smoke.spec.ts` | Playwright：未登录 / sales / admin / 无角色 四条走查 |
| `docs/RUNBOOK-REAL-ENV.md` | 本地起步、环境变量、账号、curl 验收 |
| `apps/server/data/dev.sqlite` 等 | 本地 SQLite（gitignore；由 seed 生成） |

M1 **没有**做：候选、审批、复验、审计、CSV 导入、本体版本发布/回滚、DSH 对话、MCP 工具、部署与备份。

