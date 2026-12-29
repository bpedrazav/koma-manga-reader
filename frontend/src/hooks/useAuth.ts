import { useCallback, useEffect, useState } from "react";
import { apiFetch, getStoredToken, setStoredToken } from "../lib/api";
import type { MangaSummary } from "../types/manga";

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  favorites?: MangaSummary[];
  createdAt: string;
}

const AUTH_EVENT = "koma:auth-changed";
const USER_STORAGE_KEY = "koma_auth_user";

function readStoredUser(): AuthUser | null {
  try {
    if (!getStoredToken()) return null;
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

function writeStoredUser(user: AuthUser | null): void {
  try {
    if (user) localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

let cachedUser: AuthUser | null = readStoredUser();
let initialized = false;
let refreshPromise: Promise<void> | null = null;

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(cachedUser);
  const [loading, setLoading] = useState(!initialized && Boolean(getStoredToken()));

  const refresh = useCallback(async () => {
    if (refreshPromise) return refreshPromise;

    refreshPromise = (async () => {
      try {
        const res = await apiFetch("/api/auth/me");
        if (res.ok) {
          const json = (await res.json()) as { user: AuthUser };
          cachedUser = json.user;
          writeStoredUser(json.user);
        } else if (res.status === 401) {
          cachedUser = null;
          setStoredToken(null);
          writeStoredUser(null);
        }
      } catch {
        // Keep cachedUser on transient network error
      } finally {
        initialized = true;
        refreshPromise = null;
        setUser(cachedUser);
        setLoading(false);
        window.dispatchEvent(new Event(AUTH_EVENT));
      }
    })();

    return refreshPromise;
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
      writeStoredUser(json.user);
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
    writeStoredUser(json.user);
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
      writeStoredUser(null);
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
    writeStoredUser(null);
    setUser(null);
    window.dispatchEvent(new Event(AUTH_EVENT));
  }, []);

  return { user, loading, refresh, register, login, logout, deleteAccount };
}
