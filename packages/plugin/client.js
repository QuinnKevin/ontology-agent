/* Client plugin: 本体工作台页面(纯 JS,经 web client 模块加载器注册)。视图模型与 src/workbench-model.js 保持一致。 */
window.__ModuleLoader__.load({
  id: "@agent-platform/plugin",
  factory: (require) => {
    const jsx = require("react/jsx-runtime");
    const React = require("react");
    const NS = "agent-platform-ontology";
    const LEVEL_TEXT = { read: "只读", "internal-write": "内部写", "external-effect": "外部效果" };
    const buildModel = (snap) => {
      const ontology = snap?.ontology ?? {};
      const objects = (ontology.objects ?? []).map(o => ({ name: o.name, displayName: o.displayName ?? o.name, visibleRoles: o.visibleRoles ?? [], properties: (o.properties ?? []).map(p => ({ name: p.name, displayName: p.displayName ?? p.name, type: p.type, required: !!p.required, sourceColumn: p.sourceColumn ?? "", allowedValues: p.allowedValues ?? [] })) }));
      const links = (ontology.links ?? []).map(l => ({ name: l.name, from: l.from, to: l.to, cardinality: l.cardinality }));
      const actions = (ontology.actions ?? []).map(a => ({ name: a.name, objectType: a.objectType, levelText: LEVEL_TEXT[a.level] ?? a.level, approvalRoles: a.approvalRoles ?? [], affected: a.affected ?? [] }));
      return { objects, links, actions, pendingDefinitions: snap?.pending_definitions ?? [], candidates: snap?.candidates ?? [], currentRole: snap?.current_role ?? "", mode: snap?.mode ?? "" };
    };
    const WorkbenchPage = () => {
      const [snap, setSnap] = React.useState(null);
      const [err, setErr] = React.useState("");
      const [view, setView] = React.useState("objects");
      const [queue, setQueue] = React.useState("pending");
      const reload = () => { fetch("/api/agent-platform/ontology-snapshot").then(r => r.json()).then(setSnap).catch(e => setErr(String(e))); };
      const post = (path, body) => fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(r => r.json());
      React.useEffect(() => { reload(); }, []);
      const base = { padding: "16px", fontFamily: "sans-serif" };
      if (err) return jsx.jsx("div", { style: base, children: "数据接口不可用:" + err });
      if (!snap) return jsx.jsx("div", { style: base, children: "加载中…" });
      const m = buildModel(snap);
      const top = "当前身份 " + m.currentRole + " · 模式 " + m.mode + " · 待批定义 " + m.pendingDefinitions.length + " · 待批候选 " + m.candidates.length;
      const card = { border: "1px solid #e0e0e0", borderRadius: "8px", padding: "10px", marginBottom: "10px" };
      const head = { fontSize: "14px", fontWeight: "600", marginBottom: "4px" };
      const small = { fontSize: "12px", color: "#666" };
      const tabStyle = (v) => ({ padding: "5px 12px", cursor: "pointer", borderRadius: "6px", fontSize: "13px", background: view === v ? "#eef4ff" : "transparent", color: view === v ? "#2b5cff" : "#555", fontWeight: view === v ? "600" : "400" });
      const objectsView = m.objects.map(o => jsx.jsx("div", { key: o.name, style: card, children: [
        jsx.jsx("div", { style: head, children: o.displayName + " (" + o.name + ")" + (o.visibleRoles.length ? " · 仅" + o.visibleRoles.join("/") + "可见" : "") }),
        ...o.properties.map(p => jsx.jsx("div", { key: p.name, style: small, children: p.displayName + " (" + p.name + ")" + (p.required ? " · 必填" : "") + " · " + p.type + (p.sourceColumn ? " · 来源列 " + p.sourceColumn : "") + (p.allowedValues.length ? " · 值域 " + p.allowedValues.join("/") : "") })),
      ] }));
      const linksView = m.links.map(l => jsx.jsx("div", { key: l.name, style: card, children: jsx.jsx("div", { style: head, children: l.from + " → " + l.to + " (" + l.cardinality + ")" }) }));
      const STATUS_TEXT = { pending: "待批准", approved: "已批准", rejected: "已驳回", expired: "已过期", revoked: "已撤销", executing: "执行中", succeeded: "执行成功", failed: "执行失败", disposed: "已处置" };
      const classify = (list) => ({
        pending: list.filter(c => c.status === "pending"),
        mine: list.filter(c => c.owner === m.currentRole),
        expired: list.filter(c => c.status === "expired"),
        disposed: list.filter(c => ["succeeded", "failed", "rejected", "revoked", "disposed"].includes(c.status)),
      });
      const qs = classify(m.candidates);
      const queueList = qs[queue] ?? [];
      const btn = { fontSize: "12px", padding: "2px 8px", borderRadius: "4px", cursor: "pointer", marginRight: "6px" };
      const rowText = (c) => c.action + " · " + (STATUS_TEXT[c.status] ?? c.status) + (c.owner ? " · 由" + c.owner + "提交" : "") + (c.reasoning ? " · " + c.reasoning : "");
      const reviewView = [
        jsx.jsx("div", { style: { display: "flex", gap: "8px", marginBottom: "10px" }, children: ["pending", "mine", "expired", "disposed"].map(k => jsx.jsx("button", { key: k, onClick: () => setQueue(k), style: tabStyle(k === queue), children: ({ pending: "待处理", mine: "我提交的", expired: "已过期", disposed: "已处置" })[k] + "(" + qs[k].length + ")" })) }),
        ...queueList.map(c => jsx.jsx("div", { key: c.id, style: card, children: [
          jsx.jsx("div", { style: head, children: rowText(c) }),
          c.status === "pending" ? jsx.jsx("div", { style: { marginTop: "6px" }, children: [
            jsx.jsx("button", { style: btn, onClick: () => post("/api/agent-platform/review-candidate", { candidate_id: c.id, decision: "approve" }).then(reload), children: "批准" }),
            jsx.jsx("button", { style: btn, onClick: () => post("/api/agent-platform/review-candidate", { candidate_id: c.id, decision: "reject", reason: "工作台驳回" }).then(reload), children: "驳回" }),
          ] }) : null,
        ] })),
      ];
      const switcher = jsx.jsx("div", { style: { display: "flex", gap: "8px", marginBottom: "10px", alignItems: "center" }, children: [
        jsx.jsx("span", { style: small, children: "身份:" }),
        ["sales", "manager", "finance"].map(r => jsx.jsx("button", { key: r, onClick: () => post("/api/agent-platform/switch-role", { role: r }).then(reload), style: { ...btn, fontWeight: m.currentRole === r ? "700" : "400" }, children: ({ sales: "业务员", manager: "主管", finance: "财务" })[r] })),
        jsx.jsx("span", { style: small, children: "模式:" }),
        ["business", "admin"].map(md => jsx.jsx("button", { key: md, onClick: () => post("/api/agent-platform/switch-mode", { mode: md }).then(reload), style: { ...btn, fontWeight: m.mode === md ? "700" : "400" }, children: md === "admin" ? "本体管理" : "业务" })),
      ] });
      const LAYER_TEXT = { proposal: "提案", decision: "决策", execution: "执行" };
      const auditRows = (snap?.audit ?? []).map(r => {
        const d = r.detail ?? {};
        const what = d.action ?? (d.decision === "approve" ? "批准" : d.decision === "reject" ? "驳回" : (d.before !== undefined || d.after !== undefined ? "本体定义调整" : "记录"));
        const when = String(r.at ?? "").replace("T", " ").slice(0, 16);
        return jsx.jsx("div", { key: r.id ?? when + Math.random(), style: card, children: jsx.jsx("div", { style: small, children: when + " · " + (LAYER_TEXT[r.layer] ?? r.layer) + " · " + (r.actor ?? "") + " · " + what }) });
      });
      const auditView = auditRows.length ? auditRows : jsx.jsx("div", { style: small, children: "暂无审计记录。" });
      const actionsView = m.actions.map(a => jsx.jsx("div", { key: a.name, style: card, children: [
        jsx.jsx("div", { style: head, children: a.name + " · 作用于 " + a.objectType }),
        jsx.jsx("div", { style: small, children: "等级 " + a.levelText + (a.approvalRoles.length ? " · 建议批准 " + a.approvalRoles.join("/") : "") + (a.affected.length ? " · 影响 " + a.affected.map(x => x.objectType).join("/") : "") }),
      ] }));
      return jsx.jsx("div", { style: base, children: [
        jsx.jsx("div", { style: { fontSize: "16px", fontWeight: "700", marginBottom: "4px" }, children: "本体工作台" }),
        jsx.jsx("div", { style: { ...small, marginBottom: "10px" }, children: top }),
        switcher,
        jsx.jsx("div", { style: { display: "flex", gap: "8px", marginBottom: "10px" }, children: [
          jsx.jsx("button", { onClick: () => setView("objects"), style: tabStyle("objects"), children: "对象与属性" }),
          jsx.jsx("button", { onClick: () => setView("links"), style: tabStyle("links"), children: "关系" }),
          jsx.jsx("button", { onClick: () => setView("actions"), style: tabStyle("actions"), children: "动作" }),
          jsx.jsx("button", { onClick: () => setView("review"), style: tabStyle("review"), children: "审核队列" }),
          jsx.jsx("button", { onClick: () => setView("audit"), style: tabStyle("audit"), children: "审计" }),
        ] }),
        view === "objects" ? objectsView : view === "links" ? linksView : view === "actions" ? actionsView : view === "review" ? reviewView : auditView,
      ] });
    };
    return {
      inject: [],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh: { panel: "本体工作台" }, en: { panel: "Ontology" } }), "agent-platform-ontology: locale");
        ctx.effect(() => {
          ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
            name: "sidebar.panellist", id: "agent-platform-ontology", order: 1, label: () => ctx.locale.bind(NS)("panel"), locale: NS,
          }, () => jsx.jsx("span", { children: "本" })));
          ctx.slots.inject("main", function* () {
            yield ctx.slots.register({ name: "main", key: "agent-platform-ontology", locale: NS }, WorkbenchPage);
          });
        }, "agent-platform-ontology: slots");
      },
    };
  },
});