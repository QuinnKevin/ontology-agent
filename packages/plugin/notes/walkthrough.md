# 演示级验收走查清单（Task 7）

> 时间: 2026-12-13 ｜ 状态: 待用户在 GUI 完成（Agent 无浏览器控制权，按 verification.md 口径如实记录）

## 已验证（自动化）
- 引擎层: 57/57 测试 + tsc 干净（计划 1）
- 插件层: 12/12 测试 + tsc 干净（服务权限过滤/校验阻断/执行器/审计三层/审批映射）
- bundle 安装: remove→install→set_plugin 全 applied；patch（含 preset 声明）解析通过
- [观察] list_plugins 快照未显示本 bundle 行——与 Task 2 相同现象，以 application: applied 为准，最终确认靠本清单第 1 步

## 待用户在 GUI 完成（新建会话验证）
1. 新建会话时预设列表出现「本体演示」(ontology-demo)；选中后能正常开场。
2. 会话中对 agent 说:「查询 kefu 对象」→ 工具调用成功（或提示数据目录为空——此时先让 agent 提交一个本体定义候选）。
3. agent 提交候选 → 出现原生批准/拒绝提示 → 点批准 → 工具结果出现 approved。
4. 点拒绝 → 出现 rejected 且原因留痕。
5. agent 提交本体定义候选（附 evidence）→ 批准后本体生效（再次查询可见新对象）。
6. 无依据(evidence 空)的提交被拒。

## 已知缺口（如实记录）
- 独立审核面板/本体管理界面 = Task 4b（Route B，路径已记录于计划 2）
- update-instance 执行函数未实现（演示只用 create-instance）
- 数据接入面板、审计查询界面后置
- 多角色: 工具以 Config.role 单角色执行；界面切换角色后置

## 走查结果(2026-12-13,用户 GUI 实操完成)
- ✅ 预设「本体演示」出现在新建会话列表并正常开场
- ✅ agent 调用本体工具(查询/提交候选/提交定义/读取定义/列候选)全部可用
- ✅ 本体定义闭环: agent 提议 kefu/baojia/create-quotation → 用户批准 → 生效(经 read_definition 核验)
- ✅ 候选闭环: agent 提交 create-quotation 候选 → 用户批准 → 系统自动执行 → baojia 实例 amount=100.00 可查询
- ✅ 审批提示正常弹出(用户点击批准); 驳回路径待补测
- 未验证: 审计三层界面展示(数据层已有单测); 无依据候选拒绝(引擎强制,插件层依赖引擎)
- 修复过程中记录的关键缺陷: render 必填、approval 方法名 request、exec.agent 取会话、Config.roles 需配置、定义条目需预校验、工具描述需写明 content 字段规范

## 走查补充(2026-12-13 下午,P0 复测)
- ✅ 驳回路径: 用户点拒绝 → 业务话「已驳回」,审计留痕(16:24 两条记录)
- ✅ 无依据预检: 工具受理前拦截,返回「缺少数据依据,无法提交候选…」,候选清单不变(仍 4 条),审计无新增
- ✅ 审计三层: 13 条记录业务化读出;提案含参数与依据;定义调整不再误标撤销
- ✅ persona 业务判断: agent 主动拒绝无依据提交、不编造数据
- 待办(P1): 独立审核面板(Route B)、数据接入面板、update-instance、多角色切换
