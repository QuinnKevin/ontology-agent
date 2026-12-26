import { useCallback, useEffect, useState } from 'react';
import { api, type AdminUser, type DataResponse, type Me, type Ontology, type OntologyObject } from './api';
import { LoginPage } from './pages/LoginPage';
import { OntologyPage } from './pages/OntologyPage';
import { DataPage } from './pages/DataPage';

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export default function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [ontology, setOntology] = useState<Ontology | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [data, setData] = useState<DataResponse | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadSession = useCallback(async (meData: Me) => {
    setMe(meData);
    setLoadError(null);
    try {
      const o = await api.ontology();
      setOntology(o);
      if (meData.role?.name === 'admin') setAdminUsers((await api.adminUsers()).users);
      else setAdminUsers([]);
    } catch (e) {
      setLoadError(errorText(e));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const meData = await api.me();
        if (!cancelled) await loadSession(meData);
      } catch {
        if (!cancelled) setMe(null);
      }
    })();
    return () => { cancelled = true; };
  }, [loadSession]);

  const onLoggedIn = useCallback(async () => {
    await loadSession(await api.me());
  }, [loadSession]);

  const selectObject = useCallback(async (name: string) => {
    setSelected(name);
    setData(null);
    setDataError(null);
    try {
      setData(await api.data(name));
    } catch (e) {
      setDataError(errorText(e));
    }
  }, []);

  async function logout() {
    try { await api.logout(); } catch { /* ignore */ }
    setMe(null);
    setOntology(null);
    setSelected(null);
    setData(null);
    setAdminUsers([]);
  }

  if (me === undefined) {
    return <main className="page"><p className="muted">加载中…</p></main>;
  }
  if (me === null) return <LoginPage onLoggedIn={onLoggedIn} />;

  const selectedObject: OntologyObject | undefined = ontology?.objects.find((o) => o.name === selected);

  return (
    <main className="page">
      <header className="topbar">
        <h1>本体平台</h1>
        <div className="who">
          <span data-testid="current-user">{me.name}</span>
          <span data-testid="current-role" className="badge">{me.role ? me.role.label : '未分配角色'}</span>
          <button type="button" className="link-button" onClick={logout}>退出登录</button>
        </div>
      </header>

      {loadError && <p className="error" role="alert">{loadError}</p>}

      {ontology && (
        <OntologyPage objects={ontology.objects} selected={selected} onSelect={selectObject} />
      )}

      {selectedObject && (
        <DataPage object={selectedObject} data={data} error={dataError} />
      )}

      {me.role?.name === 'admin' && (
        <section className="card" data-testid="admin-users">
          <h2>用户管理</h2>
          <table>
            <thead><tr><th>邮箱</th><th>姓名</th><th>角色</th></tr></thead>
            <tbody>
              {adminUsers.map((u) => (
                <tr key={u.id}>
                  <td>{u.email}</td>
                  <td>{u.name}</td>
                  <td>{u.role?.label ?? '未分配'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}
