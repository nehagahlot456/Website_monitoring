import { createContext, useContext } from "react";

/** "user": tests websites and reads reports. "developer": also sees the technical details. */
export type Role = "user" | "developer";

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
}

export interface AuthContextValue {
  /** undefined while the session is still being checked, null when logged out */
  user: User | null | undefined;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string, role: Role) => Promise<void>;
  /** Switches the account between user and developer */
  setRole: (role: Role) => Promise<void>;
  logout: () => Promise<void>;
  /** Marks the user as logged out locally, e.g. after the API answers 401 */
  clearUser: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

/** True when the signed-in account is a developer (shows technical details in reports). */
export function useIsDeveloper() {
  return useAuth().user?.role === "developer";
}
