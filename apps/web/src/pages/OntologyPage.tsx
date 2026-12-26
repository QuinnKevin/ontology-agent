import type { OntologyObject } from '../api';

export function OntologyPage({ objects, selected, onSelect }: {
  objects: OntologyObject[];
  selected: string | null;
  onSelect: (name: string) => void;
}) {
  return (
    <section className="card">
      <h2>本体对象</h2>
      {objects.length === 0 ? (
        <p data-testid="empty-state">当前账号还没有被授权查看的对象。请联系管理员分配角色与权限。</p>
      ) : (
        <div className="object-list">
          {objects.map((o) => (
            <button
              key={o.name}
              type="button"
              data-testid="ontology-object"
              className={selected === o.name ? 'object-button active' : 'object-button'}
              onClick={() => onSelect(o.name)}
            >
              {o.displayName ?? o.name} <span className="muted">{o.name}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
