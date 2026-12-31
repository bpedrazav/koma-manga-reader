import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../lib/api";
import type { ReadingHistoryEntry, ReadingStatus } from "../types/manga";
import { updateCachedHistory, useAuth } from "./useAuth";

const HISTORY_KEY = "koma_reading_history";
const HISTORY_OWNER_KEY = "koma_history_owner";
const HISTORY_EVENT = "koma:history-changed";
const MAX_HISTORY_ENTRIES = 200;
const MAX_READ_CHAPTERS = 500;

let lastSyncedKey: string | null = null;

function buildSyncKey(userId: string, entries: ReadingHistoryEntry[]): string {
  const sig = entries
    .map(
      (e) =>
        `${e.mangaId}@${e.lastChapterId}:${e.completed ? 1 : 0}:${e.readChapters.length}:${e.updatedAt}`
    )
    .join("|");
  return `${userId}::${sig}`;
}

function repairHistoryEntry(entry: ReadingHistoryEntry): {
  entry: ReadingHistoryEntry;
  changed: boolean;
} {
  if (!entry.lastChapterId?.startsWith("mp:")) {
    return { entry, changed: false };
  }
  let decoded = "";
  try {
    decoded = decodeURIComponent(entry.lastChapterId.slice(3));
  } catch {
    decoded = entry.lastChapterId.slice(3);
  }
  const match = decoded.match(/chapter[\s_-]+(\d+(?:\.\d+)?)/i);
  if (!match) {
    return { entry, changed: false };
  }
  const realCh = match[1];
  const cleanedTitle =
    entry.title.replace(/\s+chapter\s+[\d.]+.*$/i, "").trim() || entry.title;
  const hasBadNum = entry.lastChapterNumber !== realCh;
  const hasBadTitle = cleanedTitle !== entry.title;

  if (!hasBadNum && !hasBadTitle) {
    return { entry, changed: false };
  }

  const bogusNum =
    entry.lastChapterNumber && entry.lastChapterNumber !== realCh
      ? entry.lastChapterNumber
      : null;
  const nextReadSet = new Set(
    (Array.isArray(entry.readChapters) ? entry.readChapters : []).filter(
      (ch) => !bogusNum || ch !== `ch:${bogusNum}`
    )
  );
  nextReadSet.add(`ch:${realCh}`);

  return {
    entry: {
      ...entry,
      title: cleanedTitle,
      lastChapterNumber: realCh,
      readChapters: Array.from(nextReadSet).slice(-MAX_READ_CHAPTERS),
    },
    changed: true,
  };
}

function repairHistoryList(entries: ReadingHistoryEntry[]): {
  entries: ReadingHistoryEntry[];
  changed: boolean;
} {
  let changed = false;
  const repaired = entries.map((item) => {
    const res = repairHistoryEntry(item);
    if (res.changed) changed = true;
    return res.entry;
  });
  return { entries: repaired, changed };
}

function readHistory(): ReadingHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return repairHistoryList(parsed as ReadingHistoryEntry[]).entries;
  } catch {
    return [];
  }
}

function saveHistoryLocal(next: ReadingHistoryEntry[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  window.dispatchEvent(new Event(HISTORY_EVENT));
}

async function saveHistoryRemote(next: ReadingHistoryEntry[]) {
  try {
    await apiFetch("/api/auth/history", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ readingHistory: next }),
    });
  } catch {
    // Non-critical network failure
  }
}

function chapterKey(chapterId: string, chapterNumber: string | null): string {
  const cleanNum = chapterNumber?.trim();
  if (cleanNum) return `ch:${cleanNum}`;
  return `id:${chapterId}`;
}

function mergeEntries(
  local: ReadingHistoryEntry[],
  remote: ReadingHistoryEntry[]
): { merged: ReadingHistoryEntry[]; localContributed: boolean } {
  const map = new Map<string, ReadingHistoryEntry>();
  let localContributed = false;

  for (const rawR of remote) {
    const r = repairHistoryEntry(rawR).entry;
    map.set(r.mangaId, r);
  }

  for (const rawL of local) {
    const l = repairHistoryEntry(rawL).entry;
    const r = map.get(l.mangaId);
    if (!r) {
      map.set(l.mangaId, l);
      localContributed = true;
      continue;
    }

    const lTime = Date.parse(l.updatedAt) || 0;
    const rTime = Date.parse(r.updatedAt) || 0;
    const mergedReadSet = new Set<string>([...r.readChapters, ...l.readChapters]);
    const mergedRead = Array.from(mergedReadSet).slice(-MAX_READ_CHAPTERS);
    const localNewer = lTime > rTime;
    const newer = localNewer ? l : r;
    const older = localNewer ? r : l;

    if (
      localNewer ||
      mergedRead.length > r.readChapters.length ||
      (l.completed && !r.completed) ||
      l.totalChapters > r.totalChapters ||
      (Boolean(l.coverUrl) && !r.coverUrl)
    ) {
      localContributed = true;
    }

    map.set(l.mangaId, {
      mangaId: l.mangaId,
      title:
        newer.title && newer.title !== "Manga"
          ? newer.title
          : older.title || newer.title,
      coverUrl: newer.coverUrl ?? older.coverUrl ?? null,
      mangaStatus:
        newer.mangaStatus && newer.mangaStatus !== "unknown"
          ? newer.mangaStatus
          : older.mangaStatus || "unknown",
      lastChapterId: newer.lastChapterId,
      lastChapterNumber: newer.lastChapterNumber,
      lastChapterTitle: newer.lastChapterTitle,
      lastLang: newer.lastLang || older.lastLang || "en",
      readChapters: mergedRead,
      totalChapters: Math.max(l.totalChapters || 0, r.totalChapters || 0),
      completed: Boolean(l.completed || r.completed),
      updatedAt: newer.updatedAt,
    });
  }

  const merged = Array.from(map.values())
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, MAX_HISTORY_ENTRIES);

  return { merged, localContributed };
}

export function classifyReadingStatus(entry: ReadingHistoryEntry): ReadingStatus {
  if (entry.completed) return "completed";
  const count = Math.max(entry.readChapters.length, 1);
  const num = entry.lastChapterNumber !== null ? Number(entry.lastChapterNumber) : NaN;
  if (
    (Number.isFinite(num) && num <= 3 && count <= 5) ||
    (!Number.isFinite(num) && count <= 2)
  ) {
    return "starting";
  }
  return "in_progress";
}

export interface RecordReadPayload {
  mangaId: string;
  title: string;
  coverUrl?: string | null;
  mangaStatus?: string;
  chapterId: string;
  chapterNumber?: string | null;
  chapterTitle?: string | null;
  lang?: string;
  totalChapters?: number;
  reachedEnd?: boolean;
}

export function useReadingHistory() {
  const { user, loading: authLoading } = useAuth();
  const [history, setHistory] = useState<ReadingHistoryEntry[]>(() => readHistory());

  useEffect(() => {
    const sync = () => setHistory(readHistory());
    window.addEventListener(HISTORY_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(HISTORY_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      lastSyncedKey = null;
      try {
        localStorage.removeItem(HISTORY_OWNER_KEY);
      } catch {
        // Ignore storage errors
      }
      return;
    }

    const rawRemote = Array.isArray(user.readingHistory) ? user.readingHistory : [];
    const repairedRemote = repairHistoryList(rawRemote);
    const remote = repairedRemote.entries;
    const syncKey = buildSyncKey(user.id, remote);
    if (lastSyncedKey === syncKey) return;
    lastSyncedKey = syncKey;

    let owner: string | null = null;
    try {
      owner = localStorage.getItem(HISTORY_OWNER_KEY);
    } catch {
      owner = null;
    }

    if (owner === user.id) {
      saveHistoryLocal(remote);
      setHistory(remote);
      if (repairedRemote.changed) {
        updateCachedHistory(remote);
        void saveHistoryRemote(remote);
      }
    } else {
      const local = readHistory();
      const { merged, localContributed } = mergeEntries(local, remote);

      try {
        localStorage.setItem(HISTORY_OWNER_KEY, user.id);
      } catch {
        // Ignore storage errors
      }

      saveHistoryLocal(merged);
      setHistory(merged);

      if (localContributed || repairedRemote.changed) {
        lastSyncedKey = buildSyncKey(user.id, merged);
        updateCachedHistory(merged);
        void saveHistoryRemote(merged);
      }
    }
  }, [user, authLoading]);

  const commit = useCallback(
    (next: ReadingHistoryEntry[]) => {
      const trimmed = next.slice(0, MAX_HISTORY_ENTRIES);
      saveHistoryLocal(trimmed);
      setHistory(trimmed);

      if (user) {
        try {
          localStorage.setItem(HISTORY_OWNER_KEY, user.id);
        } catch {
          // Ignore storage errors
        }
        lastSyncedKey = buildSyncKey(user.id, trimmed);
        updateCachedHistory(trimmed);
        void saveHistoryRemote(trimmed);
      }
    },
    [user]
  );

  const getProgress = useCallback(
    (mangaId: string): ReadingHistoryEntry | undefined =>
      history.find((entry) => entry.mangaId === mangaId),
    [history]
  );

  const recordRead = useCallback(
    (payload: RecordReadPayload) => {
      const current = readHistory();
      const existing = current.find((e) => e.mangaId === payload.mangaId);
      const cleanNum = payload.chapterNumber ?? null;
      const key = chapterKey(payload.chapterId, cleanNum);

      const readSet = new Set<string>(existing?.readChapters ?? []);
      readSet.add(key);
      const readChapters = Array.from(readSet).slice(-MAX_READ_CHAPTERS);

      const incomingTitle = payload.title?.trim();
      const title =
        incomingTitle && incomingTitle !== "Manga"
          ? incomingTitle
          : existing?.title || incomingTitle || "Untitled";

      const incomingStatus = payload.mangaStatus?.trim();
      const mangaStatus =
        incomingStatus && incomingStatus !== "unknown"
          ? incomingStatus
          : existing?.mangaStatus || "unknown";

      const updated: ReadingHistoryEntry = {
        mangaId: payload.mangaId,
        title,
        coverUrl: payload.coverUrl ?? existing?.coverUrl ?? null,
        mangaStatus,
        lastChapterId: payload.chapterId,
        lastChapterNumber: cleanNum,
        lastChapterTitle: payload.chapterTitle ?? null,
        lastLang: payload.lang ?? existing?.lastLang ?? "en",
        readChapters,
        totalChapters: Math.max(
          existing?.totalChapters ?? 0,
          payload.totalChapters ?? 0
        ),
        completed: Boolean(existing?.completed) || Boolean(payload.reachedEnd),
        updatedAt: new Date().toISOString(),
      };

      const next = [updated, ...current.filter((e) => e.mangaId !== payload.mangaId)];
      commit(next);
    },
    [commit]
  );

  const toggleCompleted = useCallback(
    (mangaId: string) => {
      const current = readHistory();
      const target = current.find((e) => e.mangaId === mangaId);
      if (!target) return;

      const updated: ReadingHistoryEntry = {
        ...target,
        completed: !target.completed,
        updatedAt: new Date().toISOString(),
      };
      const next = [updated, ...current.filter((e) => e.mangaId !== mangaId)];
      commit(next);
    },
    [commit]
  );

  const removeFromHistory = useCallback(
    (mangaId: string) => {
      const current = readHistory();
      const next = current.filter((e) => e.mangaId !== mangaId);
      commit(next);
    },
    [commit]
  );

  return {
    history,
    getProgress,
    recordRead,
    toggleCompleted,
    removeFromHistory,
  };
}
