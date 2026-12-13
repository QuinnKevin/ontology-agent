# 接口事实确认（计划 2 Task 0）

> 每条附来源文件与行号;执行时一律引用本文件。

## 1. 运行版本与 engines.dsh
- DSH CLI 版本: 0.3.0-rc.1（来源 dsh/package.json）
- engines.dsh 建议: ^0.3.0-rc.1

## 2. 服务提供与消费（已确认）
- 提供（来源 cordis/src/reflect.ts Context 接口声明区）: `provide(name: string, value?: any): () => void`——在当前 fiber 名下注册服务实现，返回注销函数；同作用域已提供时抛错。服务类 default export 是另一种形式（jobs-local 即此），本插件用 apply 形式 + provide。
- 消费: `get(name, strict?)` 读取；或 `inject: ['ontology']` 注入（类型经 declare module 增强，未增强时按 any）。
## 3. 工具测试套件
- Ruling: dsh-tool-testkit 未随安装发布（仅 tool-bash 的 devDependencies），不可用。工具测试改为：把每个工具的 execute 抽为纯函数（入参 args+service，出结果），用 node:test 单测；defineTool 包装层的正确性以安装激活+会话实测为准。
## 4. shipped preset 基础清单（minimal.patch.yml 全文，78 行）
```yaml
# Agent preset minimal: one `@deepseek-ai/dsh-agent-preset` declaration inserted
# after the web patch. Edits saved from the Web editor override this row's
# `config.plugins` by id from the profile patch.
- insert:
    - id: preset-minimal
      name: '@deepseek-ai/dsh-agent-preset'
      config:
        id: minimal
        order: 4
        plugins:
          - id: persona
            name: '@deepseek-ai/dsh-persona'
            config:
              prefix: You are a helpful software engineer assistant.
              complete: true
              includeRuntimeContext: false
          - id: tool-fs
            name: '@deepseek-ai/dsh-tool-fs'
            config:
              read: false
              readImage: true
              write: false
              edit: false
          - id: compaction
            name: cordis:group
            group: true
            isolate:
              compaction: true
            config:
              - id: compaction-basic
                name: '@deepseek-ai/dsh-compaction-basic'
              - id: command-compact
                name: '@deepseek-ai/dsh-command-compact'
          - id: persistent-shell
            name: cordis:group
            group: true
            isolate:
              terminals: true
            config:
              - id: pty
                name: '@deepseek-ai/dsh-terminal'
              - id: terminal-bash
                name: '@deepseek-ai/dsh-terminal-bash'
                disabled: !!js process.platform === 'win32'
                config:
                  timeoutMs: 300000
              - id: persistent-bash
                name: '@deepseek-ai/dsh-tool-bash-persistent'
                disabled: !!js process.platform === 'win32'
                config:
                  timeoutMs: 300000
                  description: |-
                    Run commands in a bash shell
                    * When invoking this tool, the contents of the "command" parameter does NOT need to be XML-escaped.
                    * Network access depends on the task environment. Prefer configured mirrors/proxies when they are available.
                    * State is persistent across command calls and discussions with the user.
                    * To inspect a particular line range of a file, e.g. lines 10-25, try 'sed -n 10,25p /path/to/the/file'.
                    * Please avoid commands that may produce a very large amount of output.
                    * Please run long lived commands in the background, e.g. 'sleep 10 &' or start a server in the background.
              - id: terminal-pwsh
                name: '@deepseek-ai/dsh-terminal-bash'
                disabled: !!js process.platform !== 'win32'
                config:
                  shellDialect: pwsh
                  timeoutMs: 300000
              - id: persistent-pwsh
                name: '@deepseek-ai/dsh-tool-pwsh-persistent'
                disabled: !!js process.platform !== 'win32'
                config:
                  timeoutMs: 300000
                  description: |-
                    Run commands in a PowerShell shell
                    * When invoking this tool, the contents of the "command" parameter does NOT need to be XML-escaped.
                    * You don't have access to the internet via this tool.
                    * State is persistent across command calls and discussions with the user.
                    * Use native Windows paths (C:\...) and $env:NAME variables; this is PowerShell, not bash.
                    * Please avoid commands that may produce a very large amount of output.
                    * Please run long lived commands in the background, e.g. 'Start-Job' or start a server with Start-Process.
```

## 9. 客户端注册必须遵守的实际契约（计划 6 走查实测,2026-12-14,来源 @linxin666/dsh-client-ui-skill-explorer 已安装插件）

- 客户端工厂返回 `{ inject: ["slots","locale","layout"], apply(ctx) {} }`,inject 必须声明要用的服务(空数组会导致 ctx.slots 缺失、注册静默失败——工作台入口不出现的原因之一)。
- `slots.inject("main", () => slots.register({ name:"main", key: PANEL_ID, inject: () => ({...}) }, Page))` 是**普通回调**,不是生成器;`slots.inject("sidebar.panellist", () => slots.register({ name:"sidebar.panellist", id: PANEL_ID, order, label: () => t("entry.label") }, Icon))`。
- 页面 fetch 用**文档相对路径(不带前导斜杠)**:`api/...`;根路径 `/api/...` 会因 `<base href="./">` 逃逸前缀而永远到不了宿主路由(官方 issue #1707)。

## 8. 客户端页面数据桥（计划 6 查证,2026-12-13/14,来源 packages/boot/plugin-manager/src/index.ts）

- 页面与宿主数据桥走本地 HTTP 路由:宿主插件 `ctx.inject(['connection'], scope => scope.connection.fetch.register({ path: '/api/...', methods: ['GET'], requestBody: 'buffered', fetch: request => Promise<Response> }))`,处理器返回标准 Web `Response`;客户端页面直接 `fetch('/api/...')`(同源)。比 typert 远程服务简单,读快照够用。
- 官方示例:`/api/plugin-manager/detail-file`(GET,返回图片/文档)。

## 7. 客户端页面架构（计划 5 Task 0 查证,2026-12-13,来源 deepseek-ai/deepseek-harness 仓库 packages/client/ui-plugin-manager）

- 客户端 UI 为 **React**(TSX + CSS Modules);页面经 `ctx.slots` 注册:主视图注册进 ui-layout 的 main 键控槽(MainPanelId),侧边栏入口注册进 ui-sidebar 的 sidebar.panellist。
- 插件宿主 ↔ 客户端数据桥 = **TypertRemoteService**(宿主侧实现服务,客户端经 ctx.remote / remoteAccess 消费);客户端包形如 packages/client/ui-xxx,exports 的 "./client" 指向 lib/client.js,构建用 tsdown。
- 本仓库现状为纯 JS 无构建链:自建客户端页面需引入客户端包 + 构建链(tsdown);快速演示路径 = DSH 个性化页面直读平台数据目录下的 ontology.json(只读、零构建、不进开源仓库)。
- 结论:本体查看页面两条路——A 个性化页面(立即可用,用户环境专属);B 客户端包产品化(开源交付物,需构建链)。

## 6. 工具参数 schema 约束（计划 3 走查实测,2026-12-13）

- 工具参数 required 只允许 true 或省略;**required: false 会导致整个插件行激活失败**,diagnostic: `unsupported JSON schema: parameters.<name>.required must be true when present`。可选参数直接省略 required 字段。
- 插件行激活失败(fiberPhase: failed)会让该行注册的全部工具从会话中消失,表现是 agent 报「本体工具未启用」。
- 修复后经 plugin_manager set_plugin 重激活即可生效,无需重启应用(需开新会话,旧会话工具清单可能已固定)。

## 5. 页面注册参照（dsh-plugin-manager）
{
  "name": "@deepseek-ai/dsh-plugin-manager",
  "description": "Current-profile plugin and bundle management shared by dsh CLI, Web and agent tools",
  "version": "0.3.0-rc.1",
  "publishConfig": {
    "access": "public"
  },
  "repository": {
    "type": "git",
    "url": "git+https://github.com/deepseek-ai/deepseek-harness.git",
    "directory": "packages/boot/plugin-manager"
  },
  "type": "module",
  "main": "lib/index.js",
  "types": "lib/types/index.d.ts",
  "exports": {
    ".": {
      "types": "./lib/types/index.d.ts",
      "default": "./lib/index.js"
    },
    "./types": {
      "types": "./lib/types/types.d.ts",
      "default": "./lib/types/types.js"
    },
    "./catalog": {

## 10. 通知投递与客户端契约(计划 6 走查修正,2026-12-14,来源:DSH 源码 dsh-schedule / dsh-api-session-controller / dsh-agent-loop)

- **唤醒 agent 用 `agent.followup(message)`,不是 inbox.splice**:splice 只把消息放进 next-turn 队列,要等下一个 turn 才消费(表现为「待发送,用户再发一条才插队」);followup 投递即唤醒 agent 起新轮。DSH 定时任务投递(dsh-schedule send())即 createUserMessage({content:[{type:'text',text}],source:{kind}})+ agent.followup。
- **live agent 查找**:`ctx.agents.get(sessionId)`(会话 id 即 agent id);未命中时忽略。投递异常一律吞掉,绝不影响审批主流程。
- **提交方会话记录**:提交工具 exec.agent.id 记入候选/定义提案(submitterSession),审批后按它投递;批量定义审批按提交方会话合并成一条汇总。
- **客户端页面契约(以已装第三方插件源码为准)**:工厂返回 {inject:[服务名],apply(ctx)};slots.inject('main', () => slots.register(...)) 用普通回调;页面 fetch 用文档相对路径(不带前导斜杠,`<base href="./">`);sidebar.panellist + main 同 key 由侧边栏 selectPanel 打开。
- **GitHub 同步**:网络可用时直接 git push(force 推完整历史)比 Git Data API 好;API 上传需限流(并发 2 + 次速率限制退避)。
## 11. 审批通知合并窗口(计划 6 终版口径,2026-12-14)

- 通知按「提交方会话 + 20 秒滑动窗口」合并:窗口内该会话的全部审批(候选与定义、批了几条)聚成一条(每行前缀「- 」);窗口结束只回窗口内已决定的部分;之后新审批开新窗、再发一条;不同提交方会话各收各的。
- 实现:createNotifyCoalescer(send, windowMs) 纯函数 + 路由侧 queue;dispose 清计时器。
## 12. 项目改名 ontology-agent(2026-12-14)

- GitHub 仓库:QuinnKevin/agent-platform → QuinnKevin/ontology-agent(旧 URL 自动重定向);本地目录 D:\dsh\diaoyan\ontology-agent;远端 origin 已更新。
- 包名:@agent-platform/* → @ontology-agent/*(plugin/core 包名、导入、客户端模块 id、锁文件、人设 moduleName);根工作区名 ontology-agent。
- 保持不变(内部标识,非项目名):插件行 id agent-platform-host、预设行 id preset-ontology-demo、API 路由前缀 api/agent-platform/*、面板 key agent-platform-workbench、数据目录 agent-platform-data——改名会破坏已装环境与存量数据,故不动。
- 本机已按新包重装:remove_bundle 旧包 → install_bundle 新目录 → 两行 applied;重启 DSH 生效。