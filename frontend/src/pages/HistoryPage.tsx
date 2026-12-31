import { ArrowLeft, BookOpen, Check, CheckCircle2, Clock, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  classifyReadingStatus,
  useReadingHistory,
} from "../hooks/useReadingHistory";
import { useUiLang } from "../i18n";
import { apiUrl } from "../lib/api";
import type { ReadingStatus } from "../types/manga";

type HistoryFilter = "all" | ReadingStatus;

export function HistoryPage() {
  const navigate = useNavigate();
  const { history, toggleCompleted, removeFromHistory } = useReadingHistory();
  const { t } = useUiLang();
  const [filter, setFilter] = useState<HistoryFilter>("all");

  const classified = useMemo(
    () =>
      history.map((entry) => ({
        entry,
        status: classifyReadingStatus(entry),
      })),
    [history]
  );

  const counts = useMemo(() => {
    const result = {
      all: classified.length,
      starting: 0,
      in_progress: 0,
      completed: 0,
    };
    for (const item of classified) {
      result[item.status] += 1;
    }
    return result;
  }, [classified]);

  const visible = useMemo(
    () =>
      filter === "all"
        ? classified
        : classified.filter((item) => item.status === filter),
    [classified, filter]
  );

  const tabs: Array<{ id: HistoryFilter; label: string; count: number }> = [
    { id: "all", label: t("historyFilterAll"), count: counts.all },
    {
      id: "starting",
      label: t("historyFilterStarting"),
      count: counts.starting,
    },
    {
      id: "in_progress",
      label: t("historyFilterInProgress"),
      count: counts.in_progress,
    },
    {
      id: "completed",
      label: t("historyFilterCompleted"),
      count: counts.completed,
    },
  ];

  function statusLabel(status: ReadingStatus): string {
    if (status === "completed") return t("historyFilterCompleted");
    if (status === "starting") return t("historyFilterStarting");
    return t("historyFilterInProgress");
  }

  return (
    <main className="catalog">
      <div className="catalog-header">
        <div>
          <button
            type="button"
            className="back-button"
            onClick={() => navigate(-1)}
          >
            <ArrowLeft size={16} />
            <span>{t("back")}</span>
          </button>
          <h1 className="catalog-title">
            {t("history")} {history.length > 0 && `(${history.length})`}
          </h1>
          <p className="catalog-subtitle">{t("historySubtitle")}</p>
        </div>
      </div>

      {history.length > 0 && (
        <div
          className="history-tabs"
          role="tablist"
          aria-label={t("history")}
        >
          {tabs.map((tab) => {
            const selected = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                className="history-tab"
                onClick={() => setFilter(tab.id)}
              >
                <span>{tab.label}</span>
                <span className="history-tab-count">{tab.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {history.length === 0 ? (
        <div className="empty-favorites">
          <Clock size={36} />
          <p>{t("historyEmpty")}</p>
          <Link to="/" className="search-button">
            {t("browseCatalog")}
          </Link>
        </div>
      ) : visible.length === 0 ? (
        <div className="empty-favorites">
          <Clock size={32} />
          <p>{t("historyEmptyFilter")}</p>
        </div>
      ) : (
        <div className="history-grid">
          {visible.map(({ entry, status }) => {
            const chText = entry.lastChapterNumber
              ? `${t("chapterShort")} ${entry.lastChapterNumber}`
              : t("chapterWord");
            const progressLine =
              entry.totalChapters > 0 && entry.lastChapterNumber
                ? `${chText} / ${entry.totalChapters}`
                : chText;

            return (
              <article key={entry.mangaId} className="history-card">
                <div className="cover-wrapper">
                  <Link
                    to={`/manga/${entry.mangaId}`}
                    className="history-cover-link"
                  >
                    {entry.coverUrl ? (
                      <img
                        className="manga-cover"
                        src={apiUrl(entry.coverUrl)}
                        alt={entry.title}
                        loading="lazy"
                      />
                    ) : (
                      <div className="cover-fallback">{t("noCover")}</div>
                    )}
                  </Link>

                  <span className={`history-status-badge ${status}`}>
                    {statusLabel(status)}
                  </span>

                  <div className="history-card-actions">
                    <button
                      type="button"
                      className={`history-card-btn ${entry.completed ? "active" : ""}`}
                      onClick={() => toggleCompleted(entry.mangaId)}
                      aria-label={
                        entry.completed
                          ? t("unmarkCompleted")
                          : t("markCompleted")
                      }
                      title={
                        entry.completed
                          ? t("unmarkCompleted")
                          : t("markCompleted")
                      }
                    >
                      {entry.completed ? (
                        <CheckCircle2 size={14} />
                      ) : (
                        <Check size={14} />
                      )}
                    </button>
                    <button
                      type="button"
                      className="history-card-btn"
                      onClick={() => removeFromHistory(entry.mangaId)}
                      aria-label={t("removeFromHistory")}
                      title={t("removeFromHistory")}
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>

                <div className="history-card-body">
                  <Link
                    to={`/manga/${entry.mangaId}`}
                    className="history-card-title"
                    title={entry.title}
                  >
                    {entry.title}
                  </Link>
                  <span className="history-progress-line">{progressLine}</span>
                  <Link
                    to={`/read/${encodeURIComponent(entry.lastChapterId)}`}
                    state={{
                      mangaId: entry.mangaId,
                      mangaTitle: entry.title,
                      mangaCoverUrl: entry.coverUrl,
                      mangaStatus: entry.mangaStatus,
                      chapterNumber: entry.lastChapterNumber,
                      lang:
                        entry.lastLang?.toLowerCase() === "es-la"
                          ? "es"
                          : entry.lastLang || "en",
                    }}
                    className="history-resume-btn"
                  >
                    <BookOpen size={13} />
                    <span>{t("resumeShort")}</span>
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
