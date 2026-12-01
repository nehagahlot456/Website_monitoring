import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { AuthContext, type Role, type User } from "../lib/auth";
import { resetHistory } from "../lib/history";

async function postAuth(path: string, body: unknown, method = "POST"): Promise<User> {
  let res: Response;
  try {
    res = await fetch(`/api/auth/${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach the PerfScope backend. Make sure `npm run dev` is running.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? `Request failed (${res.status})`);
  return data.user as User;
}

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => !cancelled && setUser(data?.user ?? null))
      .catch(() => !cancelled && setUser(null));
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const next = await postAuth("login", { email, password });
    resetHistory();
    setUser(next);
  }, []);

  const signup = useCallback(async (name: string, email: string, password: string, role: Role) => {
    const next = await postAuth("signup", { name, email, password, role });
    resetHistory();
    setUser(next);
  }, []);

  const setRole = useCallback(async (role: Role) => {
    setUser(await postAuth("me", { role }, "PATCH"));
  }, []);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    resetHistory();
    setUser(null);
  }, []);

  const clearUser = useCallback(() => {
    resetHistory();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, login, signup, setRole, logout, clearUser }),
    [user, login, signup, setRole, logout, clearUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
