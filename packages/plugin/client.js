/* Client plugin: 本体工作台页面(纯 JS,经 web client 模块加载器注册)。 */
window.__ModuleLoader__.load({
  id: '@agent-platform/plugin',
  factory: (require) => {
    const jsx = require('react/jsx-runtime');
    const NS = 'agent-platform-ontology';
    const WorkbenchPage = () => jsx.jsx("div", { style: { padding: "16px", fontFamily: "sans-serif" }, children: "本体工作台(建设中):本体查看与审核队列将在这里展示。" });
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