import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../lib/api";
import type { MangaSummary } from "../types/manga";
import { updateCachedFavorites, useAuth } from "./useAuth";

const FAVORITES_KEY = "koma_favorites";
const FAVORITES_OWNER_KEY = "koma_favorites_owner";
const FAVORITES_EVENT = "koma:favorites-changed";

let lastSyncedKey: string | null = null;

function readFavorites(): MangaSummary[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MangaSummary[]) : [];
  } catch {
    return [];
  }
}

function saveFavoritesLocal(next: MangaSummary[]) {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  window.dispatchEvent(new Event(FAVORITES_EVENT));
}

async function saveFavoritesRemote(next: MangaSummary[]) {
  try {
    await apiFetch("/api/auth/favorites", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ favorites: next }),
    });
  } catch {
    // Non-critical network failure
  }
}

export function useFavorites() {
  const { user, loading: authLoading } = useAuth();
  const [favorites, setFavorites] = useState<MangaSummary[]>(() => readFavorites());

  useEffect(() => {
    const sync = () => setFavorites(readFavorites());
    window.addEventListener(FAVORITES_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(FAVORITES_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      lastSyncedKey = null;
      try {
        localStorage.removeItem(FAVORITES_OWNER_KEY);
      } catch {
        // Ignore storage errors
      }
      return;
    }

    const remote = Array.isArray(user.favorites) ? user.favorites : [];
    const syncKey = `${user.id}:${remote.map((m) => m.id).join(",")}`;
    if (lastSyncedKey === syncKey) return;
    lastSyncedKey = syncKey;

    let owner: string | null = null;
    try {
      owner = localStorage.getItem(FAVORITES_OWNER_KEY);
    } catch {
      owner = null;
    }

    if (owner === user.id) {
      saveFavoritesLocal(remote);
      setFavorites(remote);
    } else {
      const local = readFavorites();
      const remoteIds = new Set(remote.map((m) => m.id));
      const localOnly = local.filter((m) => !remoteIds.has(m.id));
      const merged = [...localOnly, ...remote];

      try {
        localStorage.setItem(FAVORITES_OWNER_KEY, user.id);
      } catch {
        // Ignore storage errors
      }

      saveFavoritesLocal(merged);
      setFavorites(merged);

      if (localOnly.length > 0) {
        lastSyncedKey = `${user.id}:${merged.map((m) => m.id).join(",")}`;
        updateCachedFavorites(merged);
        void saveFavoritesRemote(merged);
      }
    }
  }, [user, authLoading]);

  const isFavorite = useCallback(
    (id: string) => favorites.some((item) => item.id === id),
    [favorites]
  );

  const toggleFavorite = useCallback(
    (manga: MangaSummary) => {
      const current = readFavorites();
      const exists = current.some((item) => item.id === manga.id);
      const next = exists
        ? current.filter((item) => item.id !== manga.id)
        : [manga, ...current];

      saveFavoritesLocal(next);
      setFavorites(next);

      if (user) {
        try {
          localStorage.setItem(FAVORITES_OWNER_KEY, user.id);
        } catch {
          // Ignore storage errors
        }
        lastSyncedKey = `${user.id}:${next.map((m) => m.id).join(",")}`;
        updateCachedFavorites(next);
        void saveFavoritesRemote(next);
      }
    },
    [user]
  );

  return { favorites, isFavorite, toggleFavorite };
}
