import { useCallback, useEffect, useState } from "react";
import { apiFetch, setStoredToken } from "../lib/api";

import type { MangaSummary } from "../types/manga";

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  favorites?: MangaSummary[];
  createdAt: string;
}

const AUTH_EVENT = "koma:auth-changed";

let cachedUser: AuthUser | null = null;
let initialized = false;

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(cachedUser);
  const [loading, setLoading] = useState(!initialized);

  const refresh = useCallback(async () => {
    try {
      const res = await apiFetch("/api/auth/me");
      if (res.ok) {
        const json = (await res.json()) as { user: AuthUser };
        cachedUser = json.user;
      } else {
        cachedUser = null;
        if (res.status === 401) {
          setStoredToken(null);
        }
      }
    } catch {
      cachedUser = null;
    } finally {
      initialized = true;
      setUser(cachedUser);
      setLoading(false);
      window.dispatchEvent(new Event(AUTH_EVENT));
    }
  }, []);

  useEffect(() => {
    if (!initialized) {
      void refresh();
    }
    const sync = () => setUser(cachedUser);
    window.addEventListener(AUTH_EVENT, sync);
    return () => window.removeEventListener(AUTH_EVENT, sync);
  }, [refresh]);

  const register = useCallback(
    async (username: string, email: string, password: string) => {
      const res = await apiFetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, email, password }),
      });
      const json = (await res.json()) as {
        user?: AuthUser;
        token?: string;
        error?: string;
      };
      if (!res.ok || !json.user) {
        throw new Error(json.error || "Could not create account.");
      }
      setStoredToken(json.token ?? null);
      cachedUser = json.user;
      setUser(json.user);
      window.dispatchEvent(new Event(AUTH_EVENT));
      return json.user;
    },
    []
  );

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiFetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const json = (await res.json()) as {
      user?: AuthUser;
      token?: string;
      error?: string;
    };
    if (!res.ok || !json.user) {
      throw new Error(json.error || "Invalid credentials.");
    }
    setStoredToken(json.token ?? null);
    cachedUser = json.user;
    setUser(json.user);
    window.dispatchEvent(new Event(AUTH_EVENT));
    return json.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } finally {
      setStoredToken(null);
      cachedUser = null;
      setUser(null);
      window.dispatchEvent(new Event(AUTH_EVENT));
    }
  }, []);

  const deleteAccount = useCallback(async () => {
    const res = await apiFetch("/api/auth/account", { method: "DELETE" });
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(json.error || "Could not delete account.");
    }
    setStoredToken(null);
    cachedUser = null;
    setUser(null);
    window.dispatchEvent(new Event(AUTH_EVENT));
  }, []);

  return { user, loading, refresh, register, login, logout, deleteAccount };
}
