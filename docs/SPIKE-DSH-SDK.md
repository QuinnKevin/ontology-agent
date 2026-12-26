# DSH SDK 接入技术验证（spike，2026-12-26）

| 项目 | 内容 |
| --- | --- |
| 状态 | **通过**（环境：本机；实验目录 `D:\dsh\diaoyan\spike-dsh-sdk`，不入仓库） |
| 目的 | 在写实施计划前，证明「我们的 Web 服务 + DSH SDK 运行时 + MCP 工具 + SQLite」这条链路能跑通 |
| 依据 | [ARCH-WEB.md](./ARCH-WEB.md) 第 3 节 |

## 0. 结论

**这条链路可以跑，关键假设都成立。** 没有遇到需要改变方案的问题。

- 独立 Node 进程能启动 DSH SDK 运行时（`sdk-preset` profile），用 stdio JSON-RPC 跑一个真实模型回合，拿到事件流与最终回答（首次启动约 3.2 秒）。
- 自定义本体 preset（persona + 时间上下文 + compaction）生效；**请求里只有 4 个工具**：我们通过 MCP 暴露的 ontology_query，加 3 个 MCP 资源读取工具。**没有 shell、没有文件读写、没有 web 工具**。
- 工具真的通过 MCP 被调用：事件里出现 `tool/call` → `mcp__ontology__ontology_query`，`tool/result` 返回了文本，模型据此回答。
- 会话落 SQLite（`dsh-home/sessions/.segments/sessions.sqlite`）。**结束进程后重新 resume 同一个 sessionId，能记起上一轮的暗号，也能继续调 MCP 工具**。
- 两个 DSH 运行时子进程共用一个 SQLite 会话库并发跑，各自会话成功（初步验证；还没压测）。

## 1. 环境与版本

| 项 | 值 |
| --- | --- |
| 运行时 | Node 24.22.3（本机 bundled） |
| DSH | `@deepseek-ai/dsh@0.4.0-alpha.2`（npm alpha 通道，2026-12-26 当日最新） |
| SDK client | `@deepseek-ai/dsh-sdk-client@0.4.0-alpha.2` |
| MCP SDK | v2：`@modelcontextprotocol/server@2.6.0` + `@modelcontextprotocol/fastify@2.0.1` + `@modelcontextprotocol/node@2.1.3`（先试过 v1 的 `@modelcontextprotocol/sdk@1.32.3`，也能通；正式选 v2） |
| DSH_HOME | 独立目录 `spike-dsh-sdk/dsh-home`（不动桌面端 `~/.dsh`） |
| 模型 | `deepseek-official / deepseek-v4-flash`（用本机已登录的 DeepSeek 凭据副本，验证用；不入仓库） |
| 安装 | `npm install` 741 包，约 5 分钟 |

## 2. 验证清单

| # | 验证什么 | 结果 | 证据 |
| --- | --- | --- | --- |
| 1 | 独立服务用 `DeepSeekHarness.start()` 启动 DSH 运行时并 initialize | ✅ | 启动 3.2 s；`initialize` 成功 |
| 2 | 建会话 → 发一句 → 收事件流 → 拿最终回答 | ✅ | session `session-4772…`；16 个事件、18 个通知；回答 `SPARK_OK` |
| 3 | 自定义预设替换默认 preset | ✅ | 系统消息 = 我们的中文人设；不是默认 coding agent 人设 |
| 4 | 请求里只暴露我们想要的工具 | ✅ | request header：`mcp__ontology__ontology_query` + 3 个 MCP 资源工具；无 shell / 文件 / web / subagent |
| 5 | 我们自己的 MCP server（Streamable HTTP，Bearer 头校验） | ✅ | v1 SDK 与 **v2 SDK（`@modelcontextprotocol/server` + `@modelcontextprotocol/fastify`）** 都打通；v2 的 `tools/list` → ontology_query；`tools/call` 返回「查到 2 条订单…[v2]」 |
| 6 | 模型会自动调用这个 MCP 工具并用结果回答 | ✅ | `tool/call` → `mcp__ontology__ontology_query`；`tool/result` 有文本；最终回答含「SO-1001 / SO-1002」 |
| 7 | 会话持久化改 SQLite | ✅ | `sessions/.segments/sessions.sqlite` 360 KB；JSONL 留存的是之前旧会话 |
| 8 | 进程退出后按 sessionId 恢复续聊并记住上下文 | ✅ | 新进程 `resumeSession`：同一 sessionId；答出上轮暗号 `MANGO-742` |
| 9 | 重启后 MCP 工具仍然可用 | ✅ | resume 后再次 `tool/call` → ontology_query，回答与首次一致 |
| 10 | 两个 DSH 子进程共用同一个 SQLite 会话库并发 | ✅（初步） | 两个不同 sessionId 同时跑均 completed |
| 10b | MCP v2 server ↔ DSH 0.4.0-alpha.2 | ✅ | session `session-a1ad…`；`tool/call` → `mcp__ontology__ontology_query`；tool result 含 `[v2]` |
| 11 | 自动压缩 / 跨会话检索 / skill 文件 / subagent | 未测 | 这次不需要；按需再验 |
| 12 | DSH 升级后的兼容性 | 未测（要等下一版） | 见第 5 节 |
| 13 | 多会话 / 长对话的资源占用 | 未测 | 下一步补一个简表 |

## 3. 关键做法（给实施计划用）

1. **启动**：`new DeepSeekHarness({ dshHome, profile: 'sdk-preset', patches: [...], provider: 'deepseek-official', model: 'deepseek-v4-flash', cwd })`。
2. **patch 三份**（用 `--patch` 覆盖，不改 DSH 文件）：
   - 会话持久化：`session-persistence-jsonl.disabled = true`，插入 `@deepseek-ai/dsh-session-persistence-sqlite`，root 指向 `dshHomePath('sessions')`。
   - 自定义 preset：插入 `@deepseek-ai/dsh-agent-preset`（id=ontology，persona + time-context + compaction group），并把 `agent-preset-registry.config.default` 设为 `ontology`。
   - MCP 客户端：插入 `@deepseek-ai/dsh-mcp-client`（`serverName: ontology`、`transport: streamable-http`、`url`、`headers.Authorization`）。
3. **MCP server**：v2 官方 SDK——`@modelcontextprotocol/server` 的 `McpServer.registerTool(...)` + `@modelcontextprotocol/fastify` 的 `createMcpFastifyApp()` + `@modelcontextprotocol/node` 的 `NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined })`；每个 POST 都验 `Authorization: Bearer <token>`。spike 里只做 1 个 `ontology_query` 工具。
   - 先试的 v1 `@modelcontextprotocol/sdk@1.32.3` 也能被 DSH 调通（DSH 回退到旧协议）；仍按评估改用 v2（当前官方主线）。v2 的 2026-07-28 协议是无状态每请求模型。
4. **事件**：`run()` 返回 `events`（`tool/call`、`tool/result`、`assistant/message`、`turn/end` 等）；流式展示用 `onNotification`。判断一次回合结束看 `turn/end` / `finishReason`。
5. **恢复**：新进程 `await harness.resumeSession(sessionId)` → `session.run(...)`；传同一个 sessionId 才算接上。
6. **版本信息**：SDK 的 `initialize` 返回 `serverInfo.name/version`（wire-stable identity），可以写进冒烟报告；配合 `dsh --version`。
7. **权限**：默认的 `permission-presets` 还在。我们没启用任何危险工具，所以没遇到 approval。下一步要在冒烟里也确认「没有 shell/文件工具」并锁住。

## 4. 已知限制 / 待补测

- **SDK 会挑 preset 的默认值**：`agent-preset-registry.default` 必须设为我们的 ontology 才生效；新会话会记录这个 preset。若用户用错 preset 会拿到标准 coding 工具。要落实「没有其他 preset 可选」或启动时校验。
- **每会话一个 DSH 子进程的开销**：本次只做了 2 个并发。启动 ~3 s、单轮（简单）<1 s；内存/长会话待测。若太重，可改「一进程多会话 + 串行调度」，但先按每对话一进程做。
- **MCP 工具名**会带前缀：`mcp__ontology__ontology_query`。写提示词、测试断言时用全名。换 serverName 要同步。
- **SDK 无按会话关闭**：一个子进程里会话不会释放；所以每个活跃对话一个子进程、空闲退出。恢复用 `sessionId`。
- **stdio 的 stdout 只能是 JSON-RPC**；不能混日志。日志走 stderr。
- **未测**：自动压缩触发、跨会话检索、skill 文件、DSH 的 user-question/approval、网关超时/断线重连、多用户同时发消息的压力。
- **凭据**：独立服务用服务端 API Key；spike 用了本机现有凭据的副本（只用于验证，不入仓库/文档）。

## 5. 升级兼容性：怎么验、验什么

这次只在 0.4.0-alpha.2 上跑。按「不钉版本、能跟升级」的设计，实施时把这个 spike 固化成一条 **`dsh-compat` 冒烟**（可在 CI 跑，也用于升级前）：

1. 读 `dsh --version` 与 initialize 的 `serverInfo.version`，记进结果。
2. 启动 SDK → initialize → 用 ontology preset 建会话 → 发一句会触发 MCP 工具的话。
3. 断言：`tool/call` 的名字是 `mcp__ontology__ontology_query`；`tool/result` 有我们造的标记；最终回答包含标记；请求里没有 shell/文件/web 工具。
4. `close()` → 新进程 `resumeSession` → 断言同一 sessionId、上下文能 recalled、还能调 MCP 工具。
5. 任意一步失败 → 报「当前 DSH 版本不兼容，卡在第 N 步」；拒绝把该版本用于服务。

（本次验证走的就是这 5 步，全部通过。待补：把步骤包成一个脚本。）

## 6. 下一步（写实施计划）

- 进入实施计划：服务骨架 + SQLite schema/迁移 + better-auth 登录/角色 + CASL 接入 + 本体引擎上 SQLite + 数据接入 + DSH 适配层（本轮验证的代码作为起点）+ Web 界面 + 上线准备。
- 复用/自建逐模块结论见 [REUSE-EVALUATION.md](./REUSE-EVALUATION.md)。
- 第一周以「身份 + 数据快照 + 审批复验 + 审计」为主线；DSH 对话放在适配层就绪之后接。
