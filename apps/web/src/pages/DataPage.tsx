import type { DataResponse, OntologyObject } from '../api';

export function DataPage({ object, data, error }: {
  object: OntologyObject;
  data: DataResponse | null;
  error: string | null;
}) {
  return (
    <section className="card">
      <h2>{object.displayName ?? object.name} 数据</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {!data && !error && <p className="muted">加载中…</p>}
      {data && (
        <>
          <p className="muted">共 {data.total} 条，当前显示 {data.rows.length} 条</p>
          {data.rows.length === 0 ? (
            <p data-testid="no-rows">没有符合条件的数据。</p>
          ) : (
            <table data-testid="data-table">
              <thead>
                <tr>
                  <th>编号</th>
                  {object.properties.map((p) => <th key={p.name}>{p.displayName ?? p.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.id} data-testid="data-row">
                    <td>{row.id}</td>
                    {object.properties.map((p) => <td key={p.name}>{String(row.props[p.name] ?? '')}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}
