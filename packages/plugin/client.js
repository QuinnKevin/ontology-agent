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
      React.useEffect(() => {
        fetch("/api/agent-platform/ontology-snapshot").then(r => r.json()).then(setSnap).catch(e => setErr(String(e)));
      }, []);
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
      const actionsView = m.actions.map(a => jsx.jsx("div", { key: a.name, style: card, children: [
        jsx.jsx("div", { style: head, children: a.name + " · 作用于 " + a.objectType }),
        jsx.jsx("div", { style: small, children: "等级 " + a.levelText + (a.approvalRoles.length ? " · 建议批准 " + a.approvalRoles.join("/") : "") + (a.affected.length ? " · 影响 " + a.affected.map(x => x.objectType).join("/") : "") }),
      ] }));
      return jsx.jsx("div", { style: base, children: [
        jsx.jsx("div", { style: { fontSize: "16px", fontWeight: "700", marginBottom: "4px" }, children: "本体工作台" }),
        jsx.jsx("div", { style: { ...small, marginBottom: "10px" }, children: top }),
        jsx.jsx("div", { style: { display: "flex", gap: "8px", marginBottom: "10px" }, children: [
          jsx.jsx("button", { onClick: () => setView("objects"), style: tabStyle("objects"), children: "对象与属性" }),
          jsx.jsx("button", { onClick: () => setView("links"), style: tabStyle("links"), children: "关系" }),
          jsx.jsx("button", { onClick: () => setView("actions"), style: tabStyle("actions"), children: "动作" }),
        ] }),
        view === "objects" ? objectsView : view === "links" ? linksView : actionsView,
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