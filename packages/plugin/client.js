// 本体工作台待批定义审批插件(Client 侧):
// 用槽位遮蔽(priority:-2,最低者渲染)接管既有「本体工作台」全局页
// (由 agent-platform-workbench 注册,
//  入口 id / main key 均为其包名;942fd6d5 旧行已停用,不再遮蔽):
//   - sidebar.panellist 以同一 id、更低优先级注册入口行(图标与文案不变);
//   - main 槽以同一 key、更低优先级注册本页版本,其余槽位与页面不受影响;
//   - 卸载本插件后原页面与入口自动还原,不依赖也不修改原插件。
// 本插件完整保留现页面的全部区块,并在此基础上新增(样式与现页面一致):
//   - 「数据」区块(页签):对象下拉选择器(默认第一个有数据的对象)+ 表格展示该对象实例
//     (id 列 + 各属性列,属性表头优先 displayName,无则原名),显示行数与前 20 条上限提示;
//     切换身份或点刷新后重拉快照,数据随当前身份过滤;
//   - 「待批定义」区块(页签):每条待批定义显示编号与摘要,带「批准/驳回」按钮;
//   - 驳回时展开内联原因输入(后端要求驳回必填原因,留空不能确认),确认后提交;
//   - 点击后调用 POST api/agent-platform/review-definitions
//     { decisions: [{ id, decision: 'accept'|'reject', reason? }] }(文档相对路径);
//   - 成功后自动重拉快照刷新(部分决定未生效时同样刷新并提示);
//   - 「场景操作」区块(状态行附近):「清空数据」与「载入场景包」两个按钮,confirm 确认后
//     POST api/agent-platform/reset-data | load-preset,成功提示并刷新;非本体管理模式时
//     后端拒绝,页面把后端提示展示出来(需先切换到本体管理模式)。
// 页面数据与写接口与原有页面一致(本体平台插件的同源接口,文档相对路径):
//   GET  api/agent-platform/ontology-snapshot
//   POST api/agent-platform/review-candidate | switch-role | switch-mode | reset-data | load-preset
// 本插件不写入任何数据;卸载时只移除本页入口与本页,若本页正在显示则返回会话视图。
window.__ModuleLoader__.load({
  id: '@ontology-agent/plugin',
  factory(require) {
    const React = require('react')
    const { useState, useEffect, useCallback } = React
    const h = React.createElement

    const PKG = '@ontology-agent/plugin'
    // 被接管页面的入口 id 与 main key:本插件以更低优先级遮蔽同键注册。
    const PANEL_ID = 'agent-platform-workbench'
    const NS = 'ontology-view-505255c0'
    const SNAPSHOT_URL = 'api/agent-platform/ontology-snapshot'
    const REVIEW_DEFS_URL = 'api/agent-platform/review-definitions'
    const REVIEW_URL = 'api/agent-platform/review-candidate'
    const SWITCH_ROLE_URL = 'api/agent-platform/switch-role'
    const SWITCH_MODE_URL = 'api/agent-platform/switch-mode'
    const RESET_DATA_URL = 'api/agent-platform/reset-data'
    const LOAD_PRESET_URL = 'api/agent-platform/load-preset'

    const dicts = {
      zh: {
        nav: '本体工作台',
        back: '返回会话',
        title: '本体工作台',
        subtitle: '全局本体工作台:查看本体的对象、属性、关系与动作;切换身份与模式,审批待批定义,处理审核队列,浏览最近审计记录。数据来自本体平台接口,本页自身不写入数据。',
        refresh: '刷新',
        loading: '正在读取本体快照…',
        loadError: '读取本体快照失败',
        retry: '重试',
        statusRole: '当前身份',
        statusMode: '模式',
        statusPendingDefs: '待批定义',
        statusPendingCands: '待批候选',
        sceneLabel: '场景操作',
        sceneResetData: '清空数据',
        sceneLoadPreset: '载入场景包',
        confirmResetData: '将清空平台全部业务数据(不可撤销)。确认继续?',
        confirmLoadPreset: '将载入预置场景包(恢复出厂本体定义并导入演示数据)。确认继续?',
        noticeDataReset: '已清空平台数据',
        noticePresetLoaded: '场景包已载入',
        switchRoleLabel: '身份',
        switchModeLabel: '模式',
        roleSales: '业务员',
        roleManager: '主管',
        roleFinance: '财务',
        modeBusiness: '业务',
        modeAdmin: '本体管理',
        sectionObjects: '对象与属性',
        sectionLinks: '关系',
        sectionActions: '动作',
        sectionData: '数据',
        sectionDefs: '待批定义',
        sectionReview: '审核队列',
        sectionAudit: '审计',
        empty: '暂无数据',
        propName: '属性名',
        propType: '类型',
        propRequired: '必填',
        propDisplay: '展示名',
        propSource: '来源列',
        propDomain: '值域',
        dataObjectLabel: '对象',
        colId: 'id',
        rowsLabel: '共 {n} 条',
        capLabel: '仅显示前 20 条',
        noObjects: '本体中还没有对象,或当前身份看不到任何对象数据。',
        noRows: '该对象在当前身份下没有可见数据。',
        yes: '是',
        no: '否',
        typeText: '文本',
        typeNumber: '数字',
        typeMoney: '金额',
        typeDate: '日期',
        typeReference: '引用',
        objDisplay: '展示名',
        objRoles: '可见角色',
        objProps: '属性',
        linkName: '关系名',
        linkFrom: '来源',
        linkTo: '指向',
        linkCardinality: '基数',
        actionObject: '所属对象',
        actionLevel: '等级',
        actionParams: '参数',
        actionChecks: '校验规则',
        actionFunctions: '执行功能',
        actionAffected: '影响对象',
        actionApprovalRoles: '审批角色',
        levelRead: '只读',
        levelInternalWrite: '内部写入',
        levelExternalEffect: '外部影响',
        kindObject: '对象',
        kindProperty: '属性',
        kindLink: '关系',
        kindAction: '动作',
        defIdLabel: '编号',
        defSummaryLabel: '摘要',
        proposalStatus: '状态',
        proposalEvidence: '依据',
        statusPending: '待处理',
        statusApplied: '已生效',
        statusApproved: '已批准',
        statusExecuting: '执行中',
        statusSucceeded: '已执行',
        statusFailed: '已失败',
        statusRejected: '已驳回',
        statusRevoked: '已撤销',
        statusExpired: '已过期',
        statusDisposed: '已处置',
        approveBtn: '批准',
        rejectBtn: '驳回',
        rejectReasonLabel: '驳回原因',
        rejectReasonPlaceholder: '请填写驳回原因(必填)',
        rejectConfirm: '确认驳回',
        rejectCancel: '取消',
        noticeDefAccepted: '已批准定义',
        noticeDefRejected: '已驳回定义',
        noticeDefErrors: '部分决定未生效',
        candId: '候选编号',
        candOwner: '提交身份',
        candParams: '参数',
        candReasoning: '理由',
        candCreatedAt: '提交时间',
        fnCreate: '新建实例',
        fnUpdate: '更新实例',
        fnTransition: '状态流转',
        fnCalculate: '计算',
        fnFillDefault: '默认值',
        queuePending: '待处理',
        queueMine: '我提交的',
        queueExpired: '已过期',
        queueDisposed: '已处置',
        auditTitle: '最近审计记录',
        auditLayerProposal: '提案',
        auditLayerDecision: '决策',
        auditLayerExecution: '执行',
        auditWhatApprove: '批准',
        auditWhatReject: '驳回',
        auditWhatDefinition: '本体定义调整',
        auditWhatRecord: '记录',
        auditActor: '操作人',
        auditEmpty: '暂无审计记录。',
        noticeApproved: '已批准候选',
        noticeRejected: '已驳回候选',
        noticeRoleSwitched: '身份已切换',
        noticeModeSwitched: '模式已切换',
        noticePostFailed: '操作失败',
      },
      en: {
        nav: 'Ontology workbench',
        back: 'Back to conversation',
        title: 'Ontology workbench',
        subtitle: 'Global ontology workbench: browse the ontology objects, properties, links, and actions; switch role and mode, approve pending definitions, act on the review queue, and read recent audit records. Data comes from the ontology platform API; this page writes nothing itself.',
        refresh: 'Refresh',
        loading: 'Loading ontology snapshot…',
        loadError: 'Failed to load ontology snapshot',
        retry: 'Retry',
        statusRole: 'Current role',
        statusMode: 'Mode',
        statusPendingDefs: 'Pending definitions',
        statusPendingCands: 'Pending candidates',
        sceneLabel: 'Scenario operations',
        sceneResetData: 'Clear data',
        sceneLoadPreset: 'Load preset scenario',
        confirmResetData: 'This clears all platform business data (cannot be undone). Continue?',
        confirmLoadPreset: 'This loads the preset scenario (factory ontology plus demo data). Continue?',
        noticeDataReset: 'Platform data cleared',
        noticePresetLoaded: 'Preset scenario loaded',
        switchRoleLabel: 'Role',
        switchModeLabel: 'Mode',
        roleSales: 'Sales',
        roleManager: 'Manager',
        roleFinance: 'Finance',
        modeBusiness: 'Business',
        modeAdmin: 'Ontology management',
        sectionObjects: 'Objects & properties',
        sectionLinks: 'Links',
        sectionActions: 'Actions',
        sectionData: 'Data',
        sectionDefs: 'Pending definitions',
        sectionReview: 'Review queue',
        sectionAudit: 'Audit',
        empty: 'No data',
        propName: 'Property',
        propType: 'Type',
        propRequired: 'Required',
        propDisplay: 'Display name',
        propSource: 'Source column',
        propDomain: 'Value domain',
        dataObjectLabel: 'Object',
        colId: 'id',
        rowsLabel: '{n} rows',
        capLabel: 'showing first 20 rows only',
        noObjects: 'The ontology has no objects, or none is visible to the current role.',
        noRows: 'No visible data for this object under the current role.',
        yes: 'Yes',
        no: 'No',
        typeText: 'Text',
        typeNumber: 'Number',
        typeMoney: 'Money',
        typeDate: 'Date',
        typeReference: 'Reference',
        objDisplay: 'Display name',
        objRoles: 'Visible roles',
        objProps: 'Properties',
        linkName: 'Link',
        linkFrom: 'From',
        linkTo: 'To',
        linkCardinality: 'Cardinality',
        actionObject: 'Object',
        actionLevel: 'Level',
        actionParams: 'Parameters',
        actionChecks: 'Checks',
        actionFunctions: 'Functions',
        actionAffected: 'Affects',
        actionApprovalRoles: 'Approval roles',
        levelRead: 'Read',
        levelInternalWrite: 'Internal write',
        levelExternalEffect: 'External effect',
        kindObject: 'Object',
        kindProperty: 'Property',
        kindLink: 'Link',
        kindAction: 'Action',
        defIdLabel: 'Id',
        defSummaryLabel: 'Summary',
        proposalStatus: 'Status',
        proposalEvidence: 'Evidence',
        statusPending: 'Pending',
        statusApplied: 'Applied',
        statusApproved: 'Approved',
        statusExecuting: 'Executing',
        statusSucceeded: 'Succeeded',
        statusFailed: 'Failed',
        statusRejected: 'Rejected',
        statusRevoked: 'Revoked',
        statusExpired: 'Expired',
        statusDisposed: 'Disposed',
        approveBtn: 'Approve',
        rejectBtn: 'Reject',
        rejectReasonLabel: 'Reject reason',
        rejectReasonPlaceholder: 'Reason is required to reject',
        rejectConfirm: 'Confirm reject',
        rejectCancel: 'Cancel',
        noticeDefAccepted: 'Definition approved',
        noticeDefRejected: 'Definition rejected',
        noticeDefErrors: 'Some decisions were not applied',
        candId: 'Candidate id',
        candOwner: 'Submitted as',
        candParams: 'Parameters',
        candReasoning: 'Reasoning',
        candCreatedAt: 'Submitted at',
        fnCreate: 'Create instance',
        fnUpdate: 'Update instance',
        fnTransition: 'State transition',
        fnCalculate: 'Calculate',
        fnFillDefault: 'Fill default',
        queuePending: 'Pending',
        queueMine: 'Mine',
        queueExpired: 'Expired',
        queueDisposed: 'Disposed',
        auditTitle: 'Recent audit records',
        auditLayerProposal: 'Proposal',
        auditLayerDecision: 'Decision',
        auditLayerExecution: 'Execution',
        auditWhatApprove: 'Approve',
        auditWhatReject: 'Reject',
        auditWhatDefinition: 'Definition adjustment',
        auditWhatRecord: 'Record',
        auditActor: 'Actor',
        auditEmpty: 'No audit records yet.',
        noticeApproved: 'Candidate approved',
        noticeRejected: 'Candidate rejected',
        noticeRoleSwitched: 'Role switched',
        noticeModeSwitched: 'Mode switched',
        noticePostFailed: 'Operation failed',
      },
    }

    const TYPE_KEYS = { text: 'typeText', number: 'typeNumber', money: 'typeMoney', date: 'typeDate', reference: 'typeReference' }
    const LEVEL_KEYS = { read: 'levelRead', 'internal-write': 'levelInternalWrite', 'external-effect': 'levelExternalEffect' }
    const KIND_KEYS = { object: 'kindObject', property: 'kindProperty', link: 'kindLink', action: 'kindAction' }
    const ROLE_KEYS = { sales: 'roleSales', manager: 'roleManager', finance: 'roleFinance' }
    const MODE_KEYS = { business: 'modeBusiness', admin: 'modeAdmin' }
    const LAYER_KEYS = { proposal: 'auditLayerProposal', decision: 'auditLayerDecision', execution: 'auditLayerExecution' }
    const STATUS_KEYS = {
      pending: 'statusPending',
      approved: 'statusApproved',
      executing: 'statusExecuting',
      succeeded: 'statusSucceeded',
      failed: 'statusFailed',
      rejected: 'statusRejected',
      revoked: 'statusRevoked',
      expired: 'statusExpired',
      disposed: 'statusDisposed',
      accepted: 'statusApplied',
      modified: 'statusApplied',
      applied: 'statusApplied',
    }
    const FN_KEYS = { 'create-instance': 'fnCreate', 'update-instance': 'fnUpdate', 'state-transition': 'fnTransition', calculate: 'fnCalculate', 'fill-default': 'fnFillDefault' }

    const STYLE = `
.ovg-root { isolation: isolate; flex: 1 1 auto; min-height: 0; overflow: auto; box-sizing: border-box; padding: calc(20px + var(--dsh-frame-leading-clearance, 0px)) 24px 32px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); }
.ovg-inner { max-width: 960px; margin: 0 auto; }
.ovg-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 14px; }
.ovg-header-actions { display: flex; flex: none; gap: 8px; }
.ovg-title { margin: 0 0 6px; font-size: 19px; font-weight: 600; }
.ovg-subtitle { margin: 0; font-size: 13px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }
.ovg-btn { flex: none; padding: 6px 14px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 13px; cursor: pointer; }
.ovg-btn:hover { border-color: var(--dsw-alias-border-l2); }
.ovg-btn:disabled { opacity: 0.6; cursor: default; }
.ovg-btn-approve { color: var(--dsw-alias-state-success-primary); border-color: var(--dsw-alias-state-success-primary); }
.ovg-btn-reject { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
.ovg-statusline { margin: 0 0 10px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.ovg-switcher { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); }
.ovg-switcher-label { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.ovg-scene-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); }
.ovg-switchbtn { padding: 4px 12px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 13px; cursor: pointer; }
.ovg-switchbtn:hover { border-color: var(--dsw-alias-border-l2); }
.ovg-switchbtn:disabled { opacity: 0.6; cursor: default; }
.ovg-switchbtn-active { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.ovg-notice { border-radius: 8px; padding: 8px 12px; font-size: 13px; margin: 0 0 12px; word-break: break-word; }
.ovg-notice-ok { border: 1px solid var(--dsw-alias-state-success-primary); color: var(--dsw-alias-state-success-primary); }
.ovg-notice-bad { border: 1px solid var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
.ovg-tabs { display: flex; gap: 2px; border-bottom: 1px solid var(--dsw-alias-border-l1); margin-bottom: 16px; }
.ovg-tab { padding: 8px 12px; background: none; border: none; border-bottom: 2px solid transparent; margin-bottom: -1px; color: var(--dsw-alias-label-secondary); font-size: 13px; cursor: pointer; }
.ovg-tab:hover { color: var(--dsw-alias-label-primary); }
.ovg-tab.ovg-active { color: var(--dsw-alias-label-primary); border-bottom-color: var(--dsw-alias-brand-primary); }
.ovg-count { margin-left: 6px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.ovg-card { border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); padding: 14px 16px; margin-bottom: 12px; }
.ovg-card h3 { margin: 0 0 10px; font-size: 15px; font-weight: 600; }
.ovg-card h4 { margin: 14px 0 6px; font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.ovg-group-title { margin: 18px 0 8px; font-size: 14px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.ovg-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.ovg-table th, .ovg-table td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--dsw-alias-border-l1); vertical-align: top; word-break: break-word; }
.ovg-table th { color: var(--dsw-alias-label-secondary); font-weight: 500; }
.ovg-table tr:last-child td { border-bottom: none; }
.ovg-list { margin: 0; padding-left: 20px; font-size: 13px; line-height: 1.8; word-break: break-word; }
.ovg-meta-line { margin: 6px 0 0; font-size: 13px; color: var(--dsw-alias-label-secondary); word-break: break-word; }
.ovg-empty { color: var(--dsw-alias-label-secondary); font-size: 13px; padding: 24px 0; text-align: center; }
.ovg-error { border: 1px solid var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); border-radius: 8px; padding: 12px 16px; font-size: 13px; display: flex; align-items: center; justify-content: space-between; gap: 12px; word-break: break-word; }
.ovg-badge { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 12px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); margin-right: 6px; vertical-align: 1px; }
.ovg-badge.ovg-warn { color: var(--dsw-alias-state-warn-primary); border-color: var(--dsw-alias-state-warn-primary); }
.ovg-badge.ovg-ok { color: var(--dsw-alias-state-success-primary); border-color: var(--dsw-alias-state-success-primary); }
.ovg-badge.ovg-bad { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
.ovg-actions-row { display: flex; gap: 8px; margin-top: 8px; }
.ovg-picker { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); }
.ovg-picker-label { flex: none; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.ovg-select { flex: 1 1 auto; min-width: 0; max-width: 420px; padding: 6px 10px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 13px; }
.ovg-select:hover { border-color: var(--dsw-alias-border-l2); }
.ovg-card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.ovg-card-head h3 { margin: 0; font-size: 15px; font-weight: 600; word-break: break-word; }
.ovg-reason-box { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
.ovg-reason-input { padding: 6px 8px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 13px; width: 100%; box-sizing: border-box; }
.ovg-reason-input:focus { outline: none; border-color: var(--dsw-alias-brand-primary); }
.ovg-reason-input:disabled { opacity: 0.6; }
`

    function str(value) {
      if (value == null) return ''
      return String(value)
    }

    function typeLabel(t, type) {
      return TYPE_KEYS[type] ? t(TYPE_KEYS[type]) : str(type)
    }

    function roleLabel(t, role) {
      return ROLE_KEYS[role] ? t(ROLE_KEYS[role]) : str(role)
    }

    function modeLabel(t, mode) {
      return MODE_KEYS[mode] ? t(MODE_KEYS[mode]) : str(mode)
    }

    function statusLabel(t, status) {
      return STATUS_KEYS[status] ? t(STATUS_KEYS[status]) : str(status)
    }

    function badgeClassForLevel(level) {
      return level === 'external-effect' ? 'ovg-badge ovg-warn' : level === 'internal-write' ? 'ovg-badge ovg-ok' : 'ovg-badge'
    }

    function badgeClassForStatus(status) {
      if (status === 'pending' || status === 'expired') return 'ovg-badge ovg-warn'
      if (status === 'approved' || status === 'executing' || status === 'succeeded' || status === 'accepted' || status === 'modified' || status === 'applied') return 'ovg-badge ovg-ok'
      if (status === 'failed' || status === 'rejected' || status === 'revoked') return 'ovg-badge ovg-bad'
      return 'ovg-badge'
    }

    function timeText(v) {
      if (v == null || v === '') return ''
      const d = new Date(v)
      return isNaN(d.getTime()) ? str(v) : d.toLocaleString()
    }

    function paramValue(v) {
      if (v === null || v === undefined) return ''
      if (typeof v === 'object') return JSON.stringify(v)
      return str(v)
    }

    function evidenceText(ev) {
      if (ev == null) return ''
      if (typeof ev === 'string') return ev
      if (Array.isArray(ev)) {
        return ev.map((e) => (typeof e === 'string' ? e : (e && e.ref ? str(e.ref) : '') + (e && e.note ? ': ' + str(e.note) : ''))).filter((s) => s !== '').join('; ')
      }
      return str(ev)
    }

    function fieldRefText(ref) {
      if (ref == null) return ''
      if (typeof ref === 'string') return ref
      if (typeof ref === 'object') {
        if (ref.source === 'param') return ref.paramName != null ? '参数:' + str(ref.paramName) : ''
        if (ref.source === 'instance') {
          const loc = str(ref.objectType) + (ref.idParam != null ? '#' + str(ref.idParam) : '')
          return ref.prop != null ? loc + '.' + str(ref.prop) : loc
        }
        if (ref.paramName != null) return '参数:' + str(ref.paramName)
        return str(ref.objectType) + (ref.idParam != null ? '#' + str(ref.idParam) : '') + (ref.prop != null ? '.' + str(ref.prop) : '')
      }
      return str(ref)
    }

    function checkText(c) {
      if (typeof c === 'string') return c
      if (c && typeof c === 'object') {
        if (c.kind === 'equals') return fieldRefText(c.left) + ' = ' + fieldRefText(c.right)
        if (c.kind === 'in-range') {
          const range = (c.min != null ? '≥ ' + str(c.min) : '') + (c.min != null && c.max != null ? ' 且 ' : '') + (c.max != null ? '≤ ' + str(c.max) : '')
          return fieldRefText(c.field) + ' ' + range
        }
        const inst = c.instance
        const loc = inst && inst.objectType ? str(inst.objectType) + (inst.idParam ? '#' + str(inst.idParam) : '') : null
        return (loc ? loc + ': ' : '') + (c.rule != null ? str(c.rule) : JSON.stringify(c))
      }
      return str(c)
    }

    function fnText(f, t) {
      if (typeof f === 'string') return FN_KEYS[f] ? t(FN_KEYS[f]) : f
      if (f && typeof f === 'object') {
        const base = FN_KEYS[f.fn] ? t(FN_KEYS[f.fn]) : str(f.fn)
        const parts = []
        if (f.objectType) parts.push(str(f.objectType))
        if (f.idParam) parts.push('#' + str(f.idParam))
        if (f.fn === 'state-transition') {
          if (f.field) parts.push(str(f.field) + ' → ' + str(f.to))
        } else if (f.fn === 'calculate') {
          parts.push(str(f.field) + ' ' + str(f.op))
        } else if (f.fn === 'fill-default') {
          parts.push(str(f.param) + ' = ' + str(f.value))
        }
        if (f.props && typeof f.props === 'object' && Object.keys(f.props).length > 0) parts.push(JSON.stringify(f.props))
        return parts.length > 0 ? base + ' (' + parts.join(', ') + ')' : base
      }
      return str(f)
    }

    function buildModel(snap) {
      const ontology = snap && snap.ontology ? snap.ontology : {}
      return {
        objects: ontology.objects || [],
        links: ontology.links || [],
        actions: ontology.actions || [],
        data: snap && snap.data ? snap.data : [],
        pendingDefinitions: snap && snap.pending_definitions ? snap.pending_definitions : [],
        candidates: snap && snap.candidates ? snap.candidates : [],
        currentRole: (snap && snap.current_role) || '',
        mode: (snap && snap.mode) || '',
        audit: snap && snap.audit ? snap.audit : [],
      }
    }

    // 待批定义摘要:按条目类型取名称(属性条目取「对象.属性」,关系条目带 from→to)。
    function proposalSummary(p) {
      const c = p && p.content ? p.content : {}
      if (p.kind === 'object') return c.name != null ? str(c.name) : ''
      if (p.kind === 'property') return (c.object != null ? str(c.object) : '') + (c.property && c.property.name != null ? '.' + str(c.property.name) : '')
      if (p.kind === 'link') return (c.name != null ? str(c.name) : '') + (c.from && c.to ? ' (' + str(c.from) + ' → ' + str(c.to) + ')' : '')
      if (p.kind === 'action') return c.name != null ? str(c.name) : ''
      return ''
    }

    // 对象属性表:属性名 / 类型 / 必填 / 展示名 / 来源列 / 值域
    function PropertyTable(props) {
      const { items, t } = props
      if (!items || items.length === 0) return h('p', { className: 'ovg-empty' }, t('empty'))
      return h('table', { className: 'ovg-table' },
        h('thead', null, h('tr', null,
          h('th', null, t('propName')),
          h('th', null, t('propType')),
          h('th', null, t('propRequired')),
          h('th', null, t('propDisplay')),
          h('th', null, t('propSource')),
          h('th', null, t('propDomain')))),
        h('tbody', null, items.map((p, i) => h('tr', { key: i },
          h('td', null, str(p && p.name)),
          h('td', null, typeLabel(t, p && p.type)),
          h('td', null, p && p.required ? t('yes') : t('no')),
          h('td', null, str(p && p.displayName)),
          h('td', null, str(p && p.sourceColumn)),
          h('td', null, Array.isArray(p && p.allowedValues) ? p.allowedValues.map(str).join(' / ') : str(p && p.allowedValues))))))
    }

    // 动作参数表:参数名 / 类型 / 必填
    function ParamsTable(props) {
      const { items, t } = props
      if (!items || items.length === 0) return null
      return h('table', { className: 'ovg-table' },
        h('thead', null, h('tr', null,
          h('th', null, t('propName')),
          h('th', null, t('propType')),
          h('th', null, t('propRequired')))),
        h('tbody', null, items.map((p, i) => h('tr', { key: i },
          h('td', null, str(p && p.name)),
          h('td', null, typeLabel(t, p && p.type)),
          h('td', null, p && p.required ? t('yes') : t('no'))))))
    }

    function ObjectsSection(props) {
      const { objects, t } = props
      if (!objects || objects.length === 0) return h('p', { className: 'ovg-empty' }, t('empty'))
      return h('div', null, objects.map((o) => h('div', { className: 'ovg-card', key: o.name },
        h('h3', null, str(o.name),
          o.displayName != null && o.displayName !== '' ? h('span', { className: 'ovg-badge' }, t('objDisplay') + ': ' + str(o.displayName)) : null),
        Array.isArray(o.visibleRoles) && o.visibleRoles.length > 0 ? h('p', { className: 'ovg-meta-line' }, t('objRoles') + ': ' + o.visibleRoles.map(str).join('、')) : null,
        h('h4', null, t('objProps')),
        h(PropertyTable, { items: o.properties, t }))))
    }

    function LinksSection(props) {
      const { links, t } = props
      if (!links || links.length === 0) return h('p', { className: 'ovg-empty' }, t('empty'))
      return h('div', null,
        h('table', { className: 'ovg-table' },
          h('thead', null, h('tr', null,
            h('th', null, t('linkName')),
            h('th', null, t('linkFrom')),
            h('th', null, t('linkTo')),
            h('th', null, t('linkCardinality')))),
          h('tbody', null, links.map((l, i) => h('tr', { key: i },
            h('td', null, str(l && l.name)),
            h('td', null, str(l && l.from)),
            h('td', null, str(l && l.to)),
            h('td', null, str(l && l.cardinality)))))))
    }

    function ActionsSection(props) {
      const { actions, t } = props
      if (!actions || actions.length === 0) return h('p', { className: 'ovg-empty' }, t('empty'))
      return h('div', null, actions.map((a) => h('div', { className: 'ovg-card', key: a.name },
        h('h3', null, str(a.name), ' ',
          h('span', { className: 'ovg-badge' }, t('actionObject') + ': ' + str(a.objectType)),
          h('span', { className: badgeClassForLevel(a.level) }, t('actionLevel') + ': ' + (LEVEL_KEYS[a.level] ? t(LEVEL_KEYS[a.level]) : str(a.level))),
          Array.isArray(a.approvalRoles) && a.approvalRoles.length > 0 ? h('span', { className: 'ovg-badge' }, t('actionApprovalRoles') + ': ' + a.approvalRoles.map(str).join('、')) : null),
        a.params && a.params.length > 0 ? h('div', null,
          h('h4', null, t('actionParams')),
          h(ParamsTable, { items: a.params, t })) : null,
        a.checks && a.checks.length > 0 ? h('div', null,
          h('h4', null, t('actionChecks')),
          h('ul', { className: 'ovg-list' }, a.checks.map((c, i) => h('li', { key: i }, checkText(c))))) : null,
        a.functions && a.functions.length > 0 ? h('div', null,
          h('h4', null, t('actionFunctions')),
          h('ul', { className: 'ovg-list' }, a.functions.map((f, i) => h('li', { key: i }, fnText(f, t))))) : null,
        a.affected && a.affected.length > 0 ? h('div', null,
          h('h4', null, t('actionAffected')),
          h('ul', { className: 'ovg-list' }, a.affected.map((x, i) => h('li', { key: i }, str(x && x.objectType) + (x && x.idParam ? '#' + str(x.idParam) : ''))))) : null)))
    }

    // 待批定义卡片:编号 + 摘要 + 状态 + 依据,待处理条目带「批准/驳回」;
    // 点「驳回」展开内联原因输入(后端要求驳回必填原因),确认后提交。
    // 原因输入框的编辑状态由页面统一持有(defReasonId / defReason),卡片自身无状态。
    function DefCard(props) {
      const { p, t, busy, editing, reason, onEditStart, onReasonChange, onConfirm, onCancel, onAccept } = props
      const summary = proposalSummary(p)
      const ev = evidenceText(p.evidence)
      return h('div', { className: 'ovg-card', key: p.id },
        h('h3', null,
          h('span', { className: 'ovg-badge' }, KIND_KEYS[p.kind] ? t(KIND_KEYS[p.kind]) : str(p.kind)),
          str(p.id),
          summary ? h('span', null, '  ·  ' + summary) : null,
          ' ',
          h('span', { className: badgeClassForStatus(p.status) }, t('proposalStatus') + ': ' + statusLabel(t, p.status))),
        p.id ? h('p', { className: 'ovg-meta-line' }, t('defIdLabel') + ': ' + str(p.id)) : null,
        h('p', { className: 'ovg-meta-line' }, t('defSummaryLabel') + ': ' + (summary || str(p.id))),
        ev ? h('p', { className: 'ovg-meta-line' }, t('proposalEvidence') + ': ' + ev) : null,
        p.status === 'pending' ? (
          editing ? h('div', { className: 'ovg-reason-box' },
            h('label', { className: 'ovg-meta-line' }, t('rejectReasonLabel')),
            h('input', {
              type: 'text',
              className: 'ovg-reason-input',
              value: reason,
              placeholder: t('rejectReasonPlaceholder'),
              disabled: busy,
              onChange: (e) => onReasonChange(e.target.value),
            }),
            h('div', { className: 'ovg-actions-row' },
              h('button', {
                type: 'button',
                className: 'ovg-btn ovg-btn-reject',
                disabled: busy || reason.trim() === '',
                onClick: () => onConfirm(p, reason.trim()),
              }, t('rejectConfirm')),
              h('button', { type: 'button', className: 'ovg-btn', disabled: busy, onClick: onCancel }, t('rejectCancel'))))
          : h('div', { className: 'ovg-actions-row' },
            h('button', { type: 'button', className: 'ovg-btn ovg-btn-approve', disabled: busy, onClick: () => onAccept(p) }, t('approveBtn')),
            h('button', { type: 'button', className: 'ovg-btn ovg-btn-reject', disabled: busy, onClick: onEditStart }, t('rejectBtn')))
        ) : null)
    }

    function DefinitionsSection(props) {
      const { pendingDefinitions, t, busy, reasonId, reason, onEditStart, onReasonChange, onConfirm, onCancel, onAccept } = props
      const defs = pendingDefinitions || []
      if (defs.length === 0) return h('p', { className: 'ovg-empty' }, t('empty'))
      return h('div', null, defs.map((p) => h(DefCard, {
        p, t, busy, onAccept, key: p.id,
        editing: reasonId === p.id,
        reason: reasonId === p.id ? reason : '',
        onEditStart: () => onEditStart(p),
        onReasonChange,
        onConfirm: (item, value) => onConfirm(item, value),
        onCancel,
      })))
    }

    // 数据区块:对象下拉选择器(默认第一个有数据的对象)+ 表格展示该对象实例行
    // (id 列 + 各属性列,属性表头优先 displayName,无则原名),count 显示行数。
    // 数据经快照接口返回并已按当前身份过滤;快照重拉(切换身份/刷新)后随身份更新。
    function DataSection(props) {
      const { data, objects, t, selected, onSelect } = props
      const items = (data || []).filter((d) => d && d.objectType != null)
      if (items.length === 0) return h('p', { className: 'ovg-empty' }, t('noObjects'))
      const objByName = new Map((objects || []).filter((o) => o && o.name != null).map((o) => [o.name, o]))
      const current = items.find((d) => d.objectType === selected)
        || items.find((d) => (d.count || 0) > 0)
        || items[0]
      const obj = current ? objByName.get(current.objectType) : null
      const propDefs = (obj && Array.isArray(obj.properties)) ? obj.properties : []
      // 属性列:先按本体属性定义顺序,列名优先 displayName,没有则用原名;
      // 行里出现、但定义里没有的键补在末尾,避免漏数据。
      const columns = propDefs
        .filter((p) => p && p.name != null)
        .map((p) => p.name)
      const seen = new Set(columns)
      const rows = Array.isArray(current && current.rows) ? current.rows : []
      for (const r of rows) {
        const props = (r && r.props && typeof r.props === 'object') ? r.props : {}
        for (const k of Object.keys(props)) {
          if (!seen.has(k)) { seen.add(k); columns.push(k) }
        }
      }
      const headerOf = (name) => {
        const def = propDefs.find((p) => p && p.name === name)
        if (def && def.displayName != null && String(def.displayName) !== '') return String(def.displayName)
        return str(name)
      }
      const nameText = (obj && obj.displayName != null && String(obj.displayName) !== '')
        ? String(obj.displayName) + ' (' + str(current.objectType) + ')'
        : str(current.objectType)
      const countText = t('rowsLabel').replace('{n}', str(current.count || 0))
        + ((current.count || 0) > rows.length ? ' · ' + t('capLabel') : '')
      const picker = h('div', { className: 'ovg-picker' },
        h('label', { className: 'ovg-picker-label', htmlFor: 'ovg-object-select' }, t('dataObjectLabel') + ':'),
        h('select', {
          id: 'ovg-object-select',
          className: 'ovg-select',
          value: current.objectType,
          onChange: (e) => onSelect(e.target.value),
        }, items.map((d) => {
          const o = objByName.get(d.objectType)
          const label = (o && o.displayName != null && String(o.displayName) !== '')
            ? String(o.displayName) + ' (' + str(d.objectType) + ')'
            : str(d.objectType)
          return h('option', { key: d.objectType, value: d.objectType },
            label + ' (' + str(d.count || 0) + ')')
        })))
      const table = rows.length === 0
        ? h('p', { className: 'ovg-empty' }, t('noRows'))
        : h('table', { className: 'ovg-table' },
            h('thead', null, h('tr', null,
              h('th', null, t('colId')),
              columns.map((name) => h('th', { key: name }, headerOf(name))))),
            h('tbody', null, rows.map((r, i) => h('tr', { key: (r && r.id != null) ? String(r.id) : 'r' + i },
              h('td', null, str(r && r.id)),
              columns.map((name) => h('td', { key: name }, paramValue(r && r.props ? r.props[name] : undefined)))))))
      return h('div', null,
        picker,
        h('div', { className: 'ovg-card' },
          h('div', { className: 'ovg-card-head' },
            h('h3', null, nameText),
            h('span', { className: 'ovg-count' }, countText)),
          table))
    }

    function QueueCard(props) {
      const { c, t, busy, onReview } = props
      return h('div', { className: 'ovg-card', key: c.id },
        h('h3', null,
          str(c.action),
          ' ',
          h('span', { className: badgeClassForStatus(c.status) }, t('proposalStatus') + ': ' + statusLabel(t, c.status))),
        c.id ? h('p', { className: 'ovg-meta-line' }, t('candId') + ': ' + str(c.id)) : null,
        c.owner != null && c.owner !== '' ? h('p', { className: 'ovg-meta-line' }, t('candOwner') + ': ' + roleLabel(t, c.owner)) : null,
        c.reasoning ? h('p', { className: 'ovg-meta-line' }, t('candReasoning') + ': ' + str(c.reasoning)) : null,
        c.params && typeof c.params === 'object' && Object.keys(c.params).length > 0 ? h('p', { className: 'ovg-meta-line' }, t('candParams') + ': ' + Object.entries(c.params).map(([k, v]) => str(k) + '=' + paramValue(v)).join('; ')) : null,
        c.createdAt ? h('p', { className: 'ovg-meta-line' }, t('candCreatedAt') + ': ' + timeText(c.createdAt)) : null,
        c.status === 'pending' ? h('div', { className: 'ovg-actions-row' },
          h('button', { type: 'button', className: 'ovg-btn ovg-btn-approve', disabled: busy, onClick: () => onReview(c, 'approve') }, t('approveBtn')),
          h('button', { type: 'button', className: 'ovg-btn ovg-btn-reject', disabled: busy, onClick: () => onReview(c, 'reject') }, t('rejectBtn'))) : null)
    }

    function ReviewSection(props) {
      const { candidates, currentRole, activeReview, setActiveReview, t, busy, onReview } = props
      const list = candidates || []
      const groups = {
        pending: list.filter((c) => c.status === 'pending'),
        mine: list.filter((c) => c.owner === currentRole),
        expired: list.filter((c) => c.status === 'expired'),
        disposed: list.filter((c) => ['succeeded', 'failed', 'rejected', 'revoked', 'disposed'].includes(c.status)),
      }
      const keys = ['pending', 'mine', 'expired', 'disposed']
      const tabs = h('nav', { className: 'ovg-tabs' }, keys.map((k) => h('button', {
        key: k,
        type: 'button',
        className: 'ovg-tab' + (activeReview === k ? ' ovg-active' : ''),
        onClick: () => setActiveReview(k),
      }, t('queue' + k.charAt(0).toUpperCase() + k.slice(1)), h('span', { className: 'ovg-count' }, String(groups[k].length)))))
      const rows = groups[activeReview] || []
      if (rows.length === 0) return h('div', null, tabs, h('p', { className: 'ovg-empty' }, t('empty')))
      return h('div', null, tabs, h('div', null, rows.map((c) => h(QueueCard, { c, t, busy, onReview, key: c.id }))))
    }

    function auditWhat(t, r) {
      const d = r && r.detail ? r.detail : {}
      if (d.action != null && d.action !== '') return str(d.action)
      if (d.decision === 'approve') return t('auditWhatApprove')
      if (d.decision === 'reject') return t('auditWhatReject')
      if (d.before !== undefined || d.after !== undefined) return t('auditWhatDefinition')
      return t('auditWhatRecord')
    }

    function AuditSection(props) {
      const { audit, t } = props
      const rows = (audit || []).slice().reverse()
      if (rows.length === 0) return h('p', { className: 'ovg-empty' }, t('auditEmpty'))
      return h('div', null,
        h('h2', { className: 'ovg-group-title' }, t('auditTitle'), h('span', { className: 'ovg-count' }, String(rows.length))),
        rows.map((r, i) => h('div', { className: 'ovg-card', key: r.id || 'a' + i },
          h('div', { className: 'ovg-meta-line' },
            timeText(r.at) + '  ·  ' + (LAYER_KEYS[r.layer] ? t(LAYER_KEYS[r.layer]) : str(r.layer)) + '  ·  ' + t('auditActor') + ': ' + str(r.actor || '') + '  ·  ' + auditWhat(t, r)))))
    }

    // 侧边栏入口图标:三个节点连成的本体图(纯装饰,颜色随侧边栏行状态)。
    function OntologyIcon({ size }) {
      return h('svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': true, style: { display: 'block' } },
        h('g', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' },
          h('path', { d: 'M7 8.2 L16.4 8.2' }),
          h('path', { d: 'M8.2 9.6 L11.4 15.6' }),
          h('path', { d: 'M15.8 9.6 L12.6 15.6' }),
          h('circle', { cx: 6.2, cy: 6.8, r: 2.4 }),
          h('circle', { cx: 17.8, cy: 6.8, r: 2.4 }),
          h('rect', { x: 9.6, y: 15.6, width: 4.8, height: 4.8, rx: 1.6 }),
          h('path', { d: 'M11 18 l1.2 1.2 l2 -2.2' })))
    }

    function createView(t, locale, getLayout) {
      function OntologyView() {
        const [snap, setSnap] = useState(null) // 0
        const [phase, setPhase] = useState('loading') // 1
        const [error, setError] = useState(null) // 2
        const [active, setActive] = useState('objects') // 3
        const [notice, setNotice] = useState(null) // 4
        const [busy, setBusy] = useState(false) // 5
        const [tick, setTick] = useState(0) // 6
        const [, setLocaleRev] = useState(0) // 7
        const [activeReview, setActiveReview] = useState('pending') // 8
        const [defReasonId, setDefReasonId] = useState(null) // 9:正在填写驳回原因的定义编号
        const [defReason, setDefReason] = useState('') // 10:驳回原因文本
        const [dataSel, setDataSel] = useState(null) // 11:数据页签当前选中的对象名

        useEffect(() => {
          const off = locale.subscribe(() => setLocaleRev((n) => n + 1))
          return () => off()
        }, [])

        useEffect(() => {
          const controller = new AbortController()
          setError(null)
          fetch(SNAPSHOT_URL, { signal: controller.signal, cache: 'no-store' })
            .then((res) => {
              if (!res.ok) throw new Error('HTTP ' + res.status)
              return res.json()
            })
            .then((body) => {
              setSnap(body)
              setPhase('ready')
              // 保持当前选择;已不存在时默认选第一个有数据的对象。
              const data = Array.isArray(body && body.data) ? body.data : []
              setDataSel((prev) => {
                if (prev && data.some((d) => d && d.objectType === prev)) return prev
                const first = data.find((d) => d && (d.count || 0) > 0) || data[0]
                return first ? first.objectType : null
              })
            })
            .catch((err) => {
              if (err && err.name === 'AbortError') return
              setError(String((err && err.message) || err))
              setNotice((n) => n || { ok: false, text: t('loadError') + ': ' + String((err && err.message) || err) })
              setPhase((p) => (p === 'loading' ? 'error' : p))
            })
          return () => controller.abort()
        }, [tick])

        const refresh = useCallback(() => setTick((n) => n + 1), [])

        // 身份可能在对话或本体工作台中切换:回到本页(重新选中本面板)时重拉快照,
        // 数据随当前身份过滤。
        useEffect(() => {
          const layout = getLayout()
          const panelInfo = layout && layout.panelInfo
          if (!panelInfo || typeof panelInfo.getSnapshot !== 'function') return
          let wasActive = false
          const read = () => {
            try { return panelInfo.getSnapshot().activePanelId === PANEL_ID } catch (e) { return false }
          }
          wasActive = read()
          const un = typeof panelInfo.subscribe === 'function' ? panelInfo.subscribe(() => {
            const active = read()
            if (active && !wasActive) refresh()
            wasActive = active
          }) : null
          return () => { if (un) un() }
        }, [refresh])

        const goBack = () => {
          const layout = getLayout()
          if (!layout) return
          try { layout.selectPanel(null) } catch (e) { /* 面板已不存在等场景,保持现状 */ }
        }

        // 审核队列「批准/驳回」:写操作完成后递增 tick 自动重新拉取快照。
        const postJson = (url, body, okText) => {
          if (busy) return
          setBusy(true)
          setNotice(null)
          fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          })
            .then((res) => res.json().catch(() => null))
            .then((r) => {
              if (r && r.ok) setNotice({ ok: true, text: okText })
              else setNotice({ ok: false, text: t('noticePostFailed') + (r && r.error ? ': ' + str(r.error) : '') })
            })
            .catch((err) => setNotice({ ok: false, text: t('noticePostFailed') + ': ' + String((err && err.message) || err) }))
            .then(() => {
              setBusy(false)
              setTick((n) => n + 1)
            })
        }

        // 待批定义「批准/驳回」:POST review-definitions,成功后自动重拉快照刷新;
        // 后端可能返回 ok:true 但部分决定未生效(errors 非空),此时提示并仍刷新。
        const postDefDecision = (p, decision, reason) => {
          if (busy) return
          setBusy(true)
          setNotice(null)
          let succeeded = false
          const body = { decisions: [{ id: p.id, decision }] }
          if (reason != null && reason !== '') body.decisions[0].reason = reason
          fetch(REVIEW_DEFS_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          })
            .then((res) => res.json().catch(() => null))
            .then((r) => {
              if (!r) { setNotice({ ok: false, text: t('noticePostFailed') }); return }
              if (r.ok) {
                succeeded = true
                const errs = Array.isArray(r.errors) ? r.errors : []
                if (errs.length > 0) setNotice({ ok: false, text: t('noticeDefErrors') + ': ' + errs.map(str).join('; ') })
                else setNotice({ ok: true, text: (decision === 'accept' ? t('noticeDefAccepted') : t('noticeDefRejected')) + ' ' + str(p.id) })
              } else {
                setNotice({ ok: false, text: t('noticePostFailed') + (r.error ? ': ' + str(r.error) : '') })
              }
            })
            .catch((err) => setNotice({ ok: false, text: t('noticePostFailed') + ': ' + String((err && err.message) || err) }))
            .then(() => {
              setBusy(false)
              if (succeeded) setTick((n) => n + 1)
            })
        }

        const onDefAccept = (p) => postDefDecision(p, 'accept', null)
        const onDefReject = (p, reason) => postDefDecision(p, 'reject', reason)
        const onDefEditStart = (p) => { setDefReasonId(p.id); setDefReason('') }
        const onDefReasonChange = (v) => setDefReason(v)
        const onDefConfirm = (p, reason) => { setDefReasonId(null); setDefReason(''); onDefReject(p, reason) }
        const onDefCancel = () => { setDefReasonId(null); setDefReason('') }

        // 场景操作「清空数据 / 载入场景包」:confirm 确认后 POST,成功提示并重拉快照;
        // 非本体管理模式时后端拒绝,页面把后端提示展示出来。
        const postScene = (url, confirmText, okText) => {
          if (busy) return
          if (typeof confirm === 'function' && !confirm(confirmText)) return
          setBusy(true)
          setNotice(null)
          let succeeded = false
          fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
          })
            .then((res) => res.json().catch(() => null))
            .then((r) => {
              if (r && r.ok) {
                succeeded = true
                setNotice({ ok: true, text: okText })
              } else {
                const errs = r && Array.isArray(r.errors) && r.errors.length > 0 ? r.errors.map(str).join('; ') : ''
                setNotice({ ok: false, text: t('noticePostFailed') + (r && r.error ? ': ' + str(r.error) : (errs ? ': ' + errs : '')) })
              }
            })
            .catch((err) => setNotice({ ok: false, text: t('noticePostFailed') + ': ' + String((err && err.message) || err) }))
            .then(() => {
              setBusy(false)
              if (succeeded) setTick((n) => n + 1)
            })
        }

        let content
        if (phase === 'loading') {
          content = h('p', { className: 'ovg-empty' }, t('loading'))
        } else if (phase === 'error') {
          content = h('div', { className: 'ovg-error' },
            h('span', null, t('loadError') + (error ? ': ' + error : '')),
            h('button', { type: 'button', className: 'ovg-btn', onClick: refresh }, t('retry')))
        } else {
          const m = buildModel(snap)
          // 「待批候选」计数按待处理(pending)候选统计:批准/驳回后数量随之变化。
          const pendingCount = m.candidates.filter((c) => c.status === 'pending').length
          const statusLine = t('statusRole') + ' ' + roleLabel(t, m.currentRole) + ' · ' + t('statusMode') + ' ' + modeLabel(t, m.mode) + ' · ' + t('statusPendingDefs') + ' ' + m.pendingDefinitions.length + ' · ' + t('statusPendingCands') + ' ' + pendingCount
          const sceneBar = h('div', { className: 'ovg-scene-bar' }, [
            h('span', { key: 'sl', className: 'ovg-switcher-label' }, t('sceneLabel') + ':'),
            h('button', {
              key: 'reset',
              type: 'button',
              className: 'ovg-btn ovg-btn-reject',
              disabled: busy,
              onClick: () => postScene(RESET_DATA_URL, t('confirmResetData'), t('noticeDataReset')),
            }, t('sceneResetData')),
            h('button', {
              key: 'load',
              type: 'button',
              className: 'ovg-btn',
              disabled: busy,
              onClick: () => postScene(LOAD_PRESET_URL, t('confirmLoadPreset'), t('noticePresetLoaded')),
            }, t('sceneLoadPreset')),
          ])
          const switcher = h('div', { className: 'ovg-switcher' }, [
            h('span', { key: 'rl', className: 'ovg-switcher-label' }, t('switchRoleLabel') + ':'),
            ...['sales', 'manager', 'finance'].map((r) => h('button', {
              key: 'r' + r,
              type: 'button',
              className: 'ovg-switchbtn' + (m.currentRole === r ? ' ovg-switchbtn-active' : ''),
              disabled: busy,
              onClick: () => postJson(SWITCH_ROLE_URL, { role: r }, t('noticeRoleSwitched')),
            }, roleLabel(t, r))),
            h('span', { key: 'ml', className: 'ovg-switcher-label' }, t('switchModeLabel') + ':'),
            ...['business', 'admin'].map((md) => h('button', {
              key: 'm' + md,
              type: 'button',
              className: 'ovg-switchbtn' + (m.mode === md ? ' ovg-switchbtn-active' : ''),
              disabled: busy,
              onClick: () => postJson(SWITCH_MODE_URL, { mode: md }, t('noticeModeSwitched')),
            }, modeLabel(t, md))),
          ])
          const sections = [
            { key: 'data', label: t('sectionData'), count: m.data.filter((d) => d && d.objectType != null).length },
            { key: 'objects', label: t('sectionObjects'), count: m.objects.length },
            { key: 'links', label: t('sectionLinks'), count: m.links.length },
            { key: 'actions', label: t('sectionActions'), count: m.actions.length },
            { key: 'defs', label: t('sectionDefs'), count: m.pendingDefinitions.length },
            { key: 'review', label: t('sectionReview'), count: pendingCount },
            { key: 'audit', label: t('sectionAudit'), count: m.audit.length },
          ]
          const tabs = h('nav', { className: 'ovg-tabs' }, sections.map((s) => h('button', {
            key: s.key,
            type: 'button',
            className: 'ovg-tab' + (active === s.key ? ' ovg-active' : ''),
            onClick: () => setActive(s.key),
          }, s.label, h('span', { className: 'ovg-count' }, String(s.count)))))
          const onReview = (c, decision) => postJson(REVIEW_URL, { candidate_id: c.id, decision }, decision === 'approve' ? t('noticeApproved') + ' ' + str(c.id) : t('noticeRejected') + ' ' + str(c.id))
          let section
          if (active === 'data') section = h(DataSection, { data: m.data, objects: m.objects, t, selected: dataSel, onSelect: setDataSel })
          else if (active === 'links') section = h(LinksSection, { links: m.links, t })
          else if (active === 'actions') section = h(ActionsSection, { actions: m.actions, t })
          else if (active === 'defs') section = h(DefinitionsSection, {
            pendingDefinitions: m.pendingDefinitions,
            t,
            busy,
            reasonId: defReasonId,
            reason: defReason,
            onEditStart: onDefEditStart,
            onReasonChange: onDefReasonChange,
            onConfirm: onDefConfirm,
            onCancel: onDefCancel,
            onAccept: onDefAccept,
          })
          else if (active === 'review') section = h(ReviewSection, { candidates: m.candidates, currentRole: m.currentRole, activeReview, setActiveReview, t, busy, onReview })
          else if (active === 'audit') section = h(AuditSection, { audit: m.audit, t })
          else section = h(ObjectsSection, { objects: m.objects, t })
          content = h('div', null,
            h('p', { className: 'ovg-statusline' }, statusLine),
            sceneBar,
            switcher,
            notice ? h('div', { className: notice.ok ? 'ovg-notice ovg-notice-ok' : 'ovg-notice ovg-notice-bad' }, notice.text) : null,
            tabs,
            section)
        }

        const layout = getLayout()
        return h('div', { className: 'ovg-root' },
          h('style', null, STYLE),
          h('div', { className: 'ovg-inner' },
            h('header', { className: 'ovg-header' },
              h('div', null,
                h('h1', { className: 'ovg-title' }, t('title')),
                h('p', { className: 'ovg-subtitle' }, t('subtitle'))),
              h('div', { className: 'ovg-header-actions' },
                layout ? h('button', { type: 'button', className: 'ovg-btn', onClick: goBack }, t('back')) : null,
                h('button', { type: 'button', className: 'ovg-btn', onClick: refresh, disabled: phase === 'loading' }, t('refresh')))),
            content))
      }
      return OntologyView
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const disposeLocale = ctx.locale.register(NS, dicts)
        const t = ctx.locale.bind(NS)
        let layout
        const disposeLayout = ctx.inject(['layout'], (scoped) => { layout = scoped.layout })
        // 以 priority:-2 遮蔽现页面的 main 注册(同一 key,最低优先级渲染)。
        const disposePanel = ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          priority: -2,
          locale: NS,
        }, createView(t, ctx.locale, () => layout)))
        // 以 priority:-2 遮蔽现入口行(同一 id,图标与文案保持原样)。
        const disposeRow = ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 20,
          priority: -2,
          locale: NS,
          label: () => t('nav'),
        }, OntologyIcon))
        return () => {
          disposePanel()
          disposeRow()
          disposeLayout()
          // 仅当本插件自己的页面正在显示时才返回会话,绝不动其他面板的选中状态。
          if (layout && layout.panelInfo && layout.panelInfo.getSnapshot().activePanelId === PANEL_ID) {
            try { layout.selectPanel(null) } catch (e) { /* 卸载过程中主面板可能已注销 */ }
          }
          disposeLocale()
        }
      },
    }
  },
})
