import { useCallback, useEffect, useState } from "react";
import type { MangaSummary } from "../types/manga";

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

export function useFavorites() {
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

  const isFavorite = useCallback(
    (id: string) => favorites.some((item) => item.id === id),
    [favorites]
  );

  const toggleFavorite = useCallback((manga: MangaSummary) => {
    const current = readFavorites();
    const exists = current.some((item) => item.id === manga.id);
    const next = exists
      ? current.filter((item) => item.id !== manga.id)
      : [manga, ...current];

    localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
    setFavorites(next);
    window.dispatchEvent(new Event(FAVORITES_EVENT));
  }, []);

  return { favorites, isFavorite, toggleFavorite };
}
