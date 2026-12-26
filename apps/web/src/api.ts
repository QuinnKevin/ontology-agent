export interface RoleRef { name: string; label: string }
export interface Me { id: string; email: string; name: string; role: RoleRef | null }
export interface OntologyProperty { name: string; displayName?: string; type?: string; required?: boolean }
export interface OntologyObject { name: string; displayName?: string; properties: OntologyProperty[] }
export interface Ontology { version: number | null; objects: OntologyObject[]; links: unknown[]; actions: unknown[] }
export interface DataRow { id: string; props: Record<string, unknown>; version: number }
export interface DataResponse { objectType: string; total: number; rows: DataRow[] }
export interface AdminUser { id: string; email: string; name: string; role: RoleRef | null }

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string> | undefined) };
  if (init.body !== undefined && init.body !== null && headers['Content-Type'] === undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, { ...init, headers });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const text = await res.text();
      if (text) message = (JSON.parse(text) as { message?: string; error?: string }).message ?? (JSON.parse(text) as { error?: string }).error ?? text;
    } catch { /* keep statusText */ }
    throw new ApiError(res.status, message);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  me: () => apiRequest<Me>('/api/me'),
  login: (email: string, password: string) => apiRequest<unknown>('/api/auth/sign-in/email', { method: 'POST', body: JSON.stringify({ email, password }) }),
  logout: () => apiRequest<unknown>('/api/auth/sign-out', { method: 'POST', body: '{}' }),
  ontology: () => apiRequest<Ontology>('/api/ontology'),
  data: (objectType: string) => apiRequest<DataResponse>('/api/data/' + encodeURIComponent(objectType)),
  adminUsers: () => apiRequest<{ users: AdminUser[] }>('/api/admin/users'),
};
