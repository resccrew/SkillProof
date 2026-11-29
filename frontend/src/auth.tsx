import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, tokens, type ApiResult, type User } from "./api/client";

type Auth = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<ApiResult<unknown>>;
  register: (payload: Parameters<typeof api.register>[0]) => Promise<ApiResult<unknown>>;
  logout: () => void;
};

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(Boolean(tokens.access));

  const loadMe = useCallback(async () => {
    const res = await api.me();
    setUser(res.ok ? res.data : null);
    setLoading(false);
    return res;
  }, []);

  useEffect(() => {
    if (tokens.access) void loadMe();
  }, [loadMe]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.login(email, password);
      if (!res.ok) return res;
      tokens.set(res.data);
      return loadMe();
    },
    [loadMe],
  );

  const register = useCallback(async (payload: Parameters<typeof api.register>[0]) => {
    const res = await api.register(payload);
    if (!res.ok) return res;
    tokens.set(res.data);
    setUser(res.data.user);
    return res;
  }, []);

  const logout = useCallback(() => {
    tokens.clear();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): Auth {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
