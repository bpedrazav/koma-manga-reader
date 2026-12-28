import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "../lib/api";
import type { MangaSummary } from "../types/manga";
import { useAuth } from "./useAuth";

const FAVORITES_KEY = "koma_favorites";
const FAVORITES_EVENT = "koma:favorites-changed";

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
  localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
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
  const { user } = useAuth();
  const [favorites, setFavorites] = useState<MangaSummary[]>(() => readFavorites());
  const syncedUserIdRef = useRef<string | null>(null);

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
    if (!user) {
      syncedUserIdRef.current = null;
      return;
    }
    if (syncedUserIdRef.current === user.id) return;
    syncedUserIdRef.current = user.id;

    const remote = Array.isArray(user.favorites) ? user.favorites : [];
    const local = readFavorites();
    const remoteIds = new Set(remote.map((m) => m.id));
    const localOnly = local.filter((m) => !remoteIds.has(m.id));
    const merged = [...localOnly, ...remote];

    saveFavoritesLocal(merged);
    setFavorites(merged);

    if (localOnly.length > 0) {
      void saveFavoritesRemote(merged);
    }
  }, [user]);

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
        void saveFavoritesRemote(next);
      }
    },
    [user]
  );

  return { favorites, isFavorite, toggleFavorite };
}
