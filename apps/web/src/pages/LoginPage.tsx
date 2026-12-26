import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';

export function LoginPage({ onLoggedIn }: { onLoggedIn: () => void | Promise<void> }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.login(email, password);
      await onLoggedIn();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? '邮箱或密码不正确' : '登录失败，请稍后再试');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page login-page">
      <h1>登录</h1>
      <p className="muted">本体平台</p>
      <form className="card form" onSubmit={submit}>
        <label htmlFor="email">邮箱</label>
        <input id="email" name="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="password">密码</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <button type="submit" disabled={busy}>{busy ? '登录中…' : '登录'}</button>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    </main>
  );
}
