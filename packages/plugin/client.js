/* Client plugin: 本体工作台页面(纯 JS,经 web client 模块加载器注册)。 */
window.__ModuleLoader__.load({
  id: '@agent-platform/plugin',
  factory: (require) => {
    const jsx = require('react/jsx-runtime');
    const React = require('react');
    const NS = 'agent-platform-ontology';
    const WorkbenchPage = () => {
      const [snap, setSnap] = React.useState(null);
      const [err, setErr] = React.useState('');
      React.useEffect(() => {
        fetch('/api/agent-platform/ontology-snapshot').then(r => r.json()).then(setSnap).catch(e => setErr(String(e)));
      }, []);
      if (err) return jsx.jsx('div', { style: { padding: '16px' }, children: '数据接口不可用:' + err });
      if (!snap) return jsx.jsx('div', { style: { padding: '16px' }, children: '加载中…' });
      const o = snap.ontology ?? {};
      const line = '对象 ' + (o.objects ?? []).length + ' 个,动作 ' + (o.actions ?? []).length + ' 个,待批定义 ' + (snap.pending_definitions ?? []).length + ' 条,待批候选 ' + (snap.candidates ?? []).length + ' 条,当前身份 ' + snap.current_role + ',模式 ' + snap.mode;
      return jsx.jsx('div', { style: { padding: '16px', fontFamily: 'sans-serif' }, children: [jsx.jsx('div', { children: '本体工作台(建设中)' }), jsx.jsx('div', { children: line })] });
    };
    return {
      inject: [],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh: { panel: '本体工作台' }, en: { panel: 'Ontology' } }), 'agent-platform-ontology: locale');
        ctx.effect(() => {
          ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist', id: 'agent-platform-ontology', order: 1, label: () => ctx.locale.bind(NS)('panel'), locale: NS,
          }, () => jsx.jsx('span', { children: '本' })));
          ctx.slots.inject('main', function* () {
            yield ctx.slots.register({ name: 'main', key: 'agent-platform-ontology', locale: NS }, WorkbenchPage);
          });
        }, 'agent-platform-ontology: slots');
      },
    };
  },
});