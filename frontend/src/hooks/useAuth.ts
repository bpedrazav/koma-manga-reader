import { useCallback, useEffect, useSyncExternalStore } from "react";
import { apiFetch, getStoredToken, setStoredToken } from "../lib/api";
import type { MangaSummary, ReadingHistoryEntry } from "../types/manga";

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  favorites?: MangaSummary[];
  readingHistory?: ReadingHistoryEntry[];
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Single shared auth store. Every component that calls useAuth() reads the
// same state, so there is exactly one /api/auth/me request and one
// "loading" flag for the whole app.
// ---------------------------------------------------------------------------

const USER_STORAGE_KEY = "koma_auth_user";

interface AuthState {
  user: AuthUser | null;
  /** true once we know whether the stored token is valid (or there is none). */
  ready: boolean;
}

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
    // Ignore storage errors (private mode, quota, etc.)
  }
}

let state: AuthState = {
  user: readStoredUser(),
  ready: !getStoredToken(),
};
const listeners = new Set<() => void>();

function setState(patch: Partial<AuthState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): AuthState {
  return state;
}

function applySession(token: string | null, user: AuthUser | null): void {
  setStoredToken(token);
  writeStoredUser(user);
  setState({ user, ready: true });
}

export function updateCachedFavorites(favorites: MangaSummary[]): void {
  if (!state.user) return;
  const nextUser: AuthUser = { ...state.user, favorites };
  writeStoredUser(nextUser);
  setState({ user: nextUser });
}

export function updateCachedHistory(readingHistory: ReadingHistoryEntry[]): void {
  if (!state.user) return;
  const nextUser: AuthUser = { ...state.user, readingHistory };
  writeStoredUser(nextUser);
  setState({ user: nextUser });
}

let inflight: { token: string; promise: Promise<AuthUser | null> } | null = null;
let initialCheckStarted = false;

/** Validates the stored token against the backend. Safe to call many times. */
export function refreshAuth(): Promise<AuthUser | null> {
  const token = getStoredToken();
  if (!token) {
    writeStoredUser(null);
    setState({ user: null, ready: true });
    return Promise.resolve(null);
  }

  if (inflight && inflight.token === token) return inflight.promise;

  const entry = { token } as { token: string; promise: Promise<AuthUser | null> };
  entry.promise = (async (): Promise<AuthUser | null> => {
    try {
      const res = await apiFetch("/api/auth/me");
      // Ignore the result if the token changed while the request was in flight
      // (e.g. user logged in/out in the meantime).
      if (getStoredToken() !== token) return state.user;

      if (res.ok) {
        const json = (await res.json()) as { user: AuthUser };
        writeStoredUser(json.user);
        setState({ user: json.user, ready: true });
        return json.user;
      } else if (res.status === 401) {
        // Only a real "invalid session" answer logs the user out.
        applySession(null, null);
        return null;
      } else {
        // 5xx / cold start: keep the cached session.
        setState({ ready: true });
        return state.user;
      }
    } catch {
      // Network error: keep the cached session.
      setState({ ready: true });
      return state.user;
    } finally {
      if (inflight === entry) inflight = null;
    }
  })();

  inflight = entry;
  return entry.promise;
}

export function useAuth() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    if (!initialCheckStarted) {
      initialCheckStarted = true;
      void refreshAuth();
    }
  }, []);

  const register = useCallback(
    async (username: string, email: string, password: string) => {
      const res = await apiFetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, email, password }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        user?: AuthUser;
        token?: string;
        error?: string;
      };
      if (!res.ok || !json.user || !json.token) {
        throw new Error(json.error || "Could not create account.");
      }
      applySession(json.token, json.user);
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
    const json = (await res.json().catch(() => ({}))) as {
      user?: AuthUser;
      token?: string;
      error?: string;
    };
    if (!res.ok || !json.user || !json.token) {
      throw new Error(json.error || "Invalid credentials.");
    }
    applySession(json.token, json.user);
    return json.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Logging out locally is enough if the network fails.
    } finally {
      applySession(null, null);
    }
  }, []);

  const deleteAccount = useCallback(async () => {
    const res = await apiFetch("/api/auth/account", { method: "DELETE" });
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(json.error || "Could not delete account.");
    }
    applySession(null, null);
  }, []);

  return {
    user: snapshot.user,
    loading: !snapshot.ready,
    refresh: refreshAuth,
    register,
    login,
    logout,
    deleteAccount,
  };
}
