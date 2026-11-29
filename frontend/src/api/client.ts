// Thin fetch wrapper: JWT storage, automatic refresh on 401, Result-style returns.

export const API_URL: string = import.meta.env.VITE_API_URL ?? "http://localhost:8000/api";
const ACCESS_KEY = "skillproof.access";
const REFRESH_KEY = "skillproof.refresh";

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: Record<string, unknown> };

/** Contract amendment: every HR user belongs to an Organization. */
export type Organization = { id: number; name: string };

export type User = {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  company: string;
  role: "hr" | "admin";
  organization?: Organization;
};

type Tokens = { access: string; refresh: string };

export const tokens = {
  get access() {
    return localStorage.getItem(ACCESS_KEY);
  },
  get refresh() {
    return localStorage.getItem(REFRESH_KEY);
  },
  set(next: Partial<Tokens>) {
    if (next.access) localStorage.setItem(ACCESS_KEY, next.access);
    if (next.refresh) localStorage.setItem(REFRESH_KEY, next.refresh);
  },
  clear() {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },
};

async function send(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  if (tokens.access) headers.set("Authorization", `Bearer ${tokens.access}`);
  return fetch(`${API_URL}${path}`, { ...init, headers });
}

async function tryRefresh(): Promise<boolean> {
  const refresh = tokens.refresh;
  if (!refresh) return false;
  const resp = await fetch(`${API_URL}/auth/refresh/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh }),
  });
  if (!resp.ok) {
    tokens.clear();
    return false;
  }
  tokens.set((await resp.json()) as Partial<Tokens>);
  return true;
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  let resp: Response;
  try {
    resp = await send(path, init);
    if (resp.status === 401 && tokens.refresh && (await tryRefresh())) {
      resp = await send(path, init);
    }
  } catch {
    return { ok: false, status: 0, error: { detail: "network" } };
  }
  const body = resp.status === 204 ? null : await resp.json().catch(() => null);
  if (!resp.ok) return { ok: false, status: resp.status, error: body ?? {} };
  return { ok: true, data: body as T };
}

const post = <T>(path: string, payload: unknown) =>
  request<T>(path, { method: "POST", body: JSON.stringify(payload) });

export const api = {
  login: (email: string, password: string) => post<Tokens>("/auth/login/", { email, password }),
  register: (payload: {
    email: string;
    password: string;
    first_name?: string;
    last_name?: string;
    company?: string;
  }) => post<Tokens & { user: User }>("/auth/register/", payload),
  me: () => request<User>("/auth/me/"),
};
