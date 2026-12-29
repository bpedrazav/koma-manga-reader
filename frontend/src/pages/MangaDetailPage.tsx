import {
  ArrowLeft,
  ArrowUpDown,
  BookOpen,
  Check,
  ExternalLink,
  Heart,
  Loader2,
  Share2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { MangaCard } from "../components/MangaCard";
import { useFavorites } from "../hooks/useFavorites";
import { useUiLang } from "../i18n";
import { apiUrl } from "../lib/api";
import type { ChapterFeedResult, ChapterSummary, MangaDetail, MangaSummary } from "../types/manga";

const LANGUAGE_OPTIONS = [
  { code: "en", label: "English" },
  { code: "es", label: "Español" },
  { code: "all", label: "All" },
] as const;

function formatDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatChapterLabel(ch: ChapterSummary): string {
  if (!ch.chapter) return "Oneshot";
  const num = Number(ch.chapter);
  if (Number.isInteger(num) && num >= 0 && num < 1000) {
    return `#${String(num).padStart(3, "0")}`;
  }
  return `#${ch.chapter}`;
}

export function MangaDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { isFavorite, toggleFavorite } = useFavorites();
  const { uiLang, t } = useUiLang();

  const [manga, setManga] = useState<MangaDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(true);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [chapters, setChapters] = useState<ChapterSummary[]>([]);
  const [chaptersLoading, setChaptersLoading] = useState(true);
  const [lang, setLang] = useState<string>(() => {
    try {
      const saved = localStorage.getItem("koma:chapter-lang");
      if (saved === "es" || saved === "all" || saved === "en") return saved;
    } catch {
      // Ignore storage errors
    }
    return uiLang;
  });

  useEffect(() => {
    try {
      localStorage.setItem("koma:chapter-lang", lang);
    } catch {
      // Ignore storage errors
    }
  }, [lang]);
  const [fallbackNote, setFallbackNote] = useState<string | null>(null);
  const [order, setOrder] = useState<"desc" | "asc">("asc");
  const [showFullDesc, setShowFullDesc] = useState(false);
  const [copied, setCopied] = useState(false);
  const [recommendations, setRecommendations] = useState<MangaSummary[]>([]);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();

    async function loadDetail() {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const res = await fetch(
          apiUrl(`/api/manga/${encodeURIComponent(id!)}?uiLang=${uiLang}`),
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error("Failed to load manga details.");
        const json = (await res.json()) as { data: MangaDetail };
        setManga(json.data);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setDetailError("Could not load manga details.");
      } finally {
        if (!controller.signal.aborted) {
          setDetailLoading(false);
        }
      }
    }

    loadDetail();
    return () => controller.abort();
  }, [id, uiLang]);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();

    async function loadChapters() {
      setChaptersLoading(true);
      setFallbackNote(null);
      try {
        const params = new URLSearchParams({ lang, order });
        const res = await fetch(
          apiUrl(`/api/manga/${encodeURIComponent(id!)}/chapters?${params.toString()}`),
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error("Failed to load chapters.");
        const json = (await res.json()) as ChapterFeedResult;
        setChapters(json.data);
        if (json.fallbackFrom && json.activeLanguage !== json.fallbackFrom) {
          setFallbackNote(
            `No chapters in ${json.fallbackFrom.toUpperCase()} — showing ${json.activeLanguage.toUpperCase()} instead.`
          );
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setChapters([]);
      } finally {
        if (!controller.signal.aborted) {
          setChaptersLoading(false);
        }
      }
    }

    loadChapters();
    return () => controller.abort();
  }, [id, lang, order]);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();

    fetch(apiUrl(`/api/manga/${encodeURIComponent(id)}/recommendations`), {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { data?: MangaSummary[] } | null) => {
        if (json?.data) setRecommendations(json.data);
      })
      .catch(() => {
        // Optional recommendations
      });

    return () => controller.abort();
  }, [id]);

  async function handleShare() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  if (detailLoading) {
    return (
      <main className="detail-page">
        <div className="detail-hero-inner">
          <Link to="/" className="back-button">
            <ArrowLeft size={16} />
            <span>Back</span>
          </Link>
          <p className="feedback">Loading manga...</p>
        </div>
      </main>
    );
  }

  if (detailError || !manga) {
    return (
      <main className="detail-page">
        <div className="detail-hero-inner">
          <Link to="/" className="back-button">
            <ArrowLeft size={16} />
            <span>Back</span>
          </Link>
          <p className="feedback error">{detailError ?? "Manga not found."}</p>
        </div>
      </main>
    );
  }

  const longDescription = manga.description.length > 340;
  const displayedDescription =
    longDescription && !showFullDesc
      ? `${manga.description.slice(0, 340).trimEnd()}...`
      : manga.description;

  const firstReadableChapter =
    order === "asc"
      ? chapters.find((ch) => !ch.externalUrl)
      : [...chapters].reverse().find((ch) => !ch.externalUrl);

  return (
    <main className="detail-page">
      <div className="detail-top-bar">
        <Link to="/" className="back-button">
          <ArrowLeft size={15} />
          <span>Back</span>
        </Link>
      </div>

      <section className="detail-hero-card">
        {manga.coverUrl && (
          <div
            className="detail-backdrop"
            style={{ backgroundImage: `url(${apiUrl(manga.coverUrl)})` }}
            aria-hidden="true"
          />
        )}
        <div className="detail-layout">
          <div className="detail-cover-wrap">
            {manga.coverUrl ? (
              <img
                className="manga-cover"
                src={apiUrl(manga.coverUrl)}
                alt={manga.title}
              />
            ) : (
              <div className="cover-fallback">No Cover</div>
            )}
          </div>

          <div className="detail-info">
            <h1 className="detail-title">{manga.title}</h1>

            <div className="detail-meta-row">
              {manga.author && <span className="detail-author">{manga.author}</span>}
              <span className="detail-status">{manga.status}</span>
              {manga.year && <span>{manga.year}</span>}
            </div>

            {manga.description && (
              <div className="detail-description">
                <p className="synopsis-label">Overview</p>
                <p>{displayedDescription}</p>
                {longDescription && (
                  <button
                    type="button"
                    className="text-link-button"
                    onClick={() => setShowFullDesc((prev) => !prev)}
                  >
                    {showFullDesc ? "Show less" : "Show more"}
                  </button>
                )}
              </div>
            )}

            <div className="detail-actions">
              <button
                type="button"
                className={`favorite-cta ${isFavorite(manga.id) ? "active" : ""}`}
                onClick={() => toggleFavorite(manga)}
              >
                <Heart
                  size={16}
                  fill={isFavorite(manga.id) ? "currentColor" : "none"}
                />
                <span>
                  {isFavorite(manga.id) ? "In Favorites" : "Add to Favorites"}
                </span>
              </button>

              {firstReadableChapter && (
                <Link
                  to={`/read/${encodeURIComponent(firstReadableChapter.id)}`}
                  state={{
                    chapters,
                    mangaId: manga.id,
                    mangaTitle: manga.title,
                    lang,
                  }}
                  className="read-first-cta"
                >
                  <BookOpen size={16} />
                  <span>
                    Read {formatChapterLabel(firstReadableChapter)}
                  </span>
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="chapters-wrapper">
        <div className="chapters-toolbar">
          <h2 className="chapters-heading">
            Chapter List {!chaptersLoading && `(${chapters.length})`}
          </h2>

          <button
            type="button"
            className="sort-button"
            onClick={() => setOrder((prev) => (prev === "desc" ? "asc" : "desc"))}
            title="Toggle chapter order"
          >
            <ArrowUpDown size={15} />
            <span>{order === "desc" ? "Newest" : "Oldest"}</span>
          </button>
        </div>

        <div className="detail-content-grid">
          <div className="chapters-column">
            {fallbackNote && <p className="fallback-banner">{fallbackNote}</p>}

          {chaptersLoading ? (
            <div className="chapters-loading-box" role="status" aria-live="polite">
              <div className="chapters-loading-header">
                <Loader2 size={18} className="chapters-spinner" />
                <div className="chapters-loading-copy">
                  <span className="chapters-loading-title">
                    {uiLang === "es"
                      ? "Buscando capítulos en los servidores..."
                      : "Searching servers for chapters..."}
                  </span>
                  <span className="chapters-loading-sub">
                    {uiLang === "es"
                      ? "Esto puede tardar unos segundos"
                      : "This may take a few seconds"}
                  </span>
                </div>
              </div>
              <div className="chapters-loading-bar" aria-hidden="true" />
              <div className="chapter-list">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div key={idx} className="chapter-row chapter-skeleton" aria-hidden="true">
                    <div className="chapter-left">
                      <div className="chapter-thumb skeleton-block" />
                      <div className="chapter-text">
                        <div className="skeleton-line chapter-skel-num" />
                        <div className="skeleton-line short chapter-skel-title" />
                      </div>
                    </div>
                    <div className="skeleton-pill" />
                  </div>
                ))}
              </div>
            </div>
          ) : chapters.length === 0 ? (
            <p className="feedback">
              No chapters available in this language. Try switching to another language in the sidebar.
            </p>
          ) : (
            <div className="chapter-scroll-box">
              <div className="chapter-list">
                {chapters.map((ch) => {
                  const label = formatChapterLabel(ch);
                  const thumb = ch.thumbnailUrl ?? manga.coverUrl;
                  const metaParts = [
                    formatDate(ch.publishedAt),
                    ch.pages > 0 ? `${ch.pages}p` : null,
                    lang === "all" ? ch.language.toUpperCase() : null,
                  ].filter(Boolean);

                  if (ch.externalUrl) {
                    return (
                      <a
                        key={ch.id}
                        href={ch.externalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="chapter-row"
                      >
                        <div className="chapter-left">
                          {thumb && (
                            <img
                              src={apiUrl(thumb)}
                              alt=""
                              className="chapter-thumb"
                              loading="lazy"
                            />
                          )}
                          <div className="chapter-text">
                            <div className="chapter-top-line">
                              <span className="chapter-number">{label}</span>
                              <span className="chapter-meta">{metaParts.join(" · ")}</span>
                            </div>
                            {ch.title && <span className="chapter-title">{ch.title}</span>}
                          </div>
                        </div>
                        <span className="chapter-badge external">
                          <ExternalLink size={12} />
                          External
                        </span>
                      </a>
                    );
                  }

                  return (
                    <Link
                      key={ch.id}
                      to={`/read/${encodeURIComponent(ch.id)}`}
                      state={{
                        chapters,
                        mangaId: manga.id,
                        mangaTitle: manga.title,
                        lang,
                      }}
                      className="chapter-row"
                    >
                      <div className="chapter-left">
                        {thumb && (
                          <img
                            src={apiUrl(thumb)}
                            alt=""
                            className="chapter-thumb"
                            loading="lazy"
                          />
                        )}
                        <div className="chapter-text">
                          <div className="chapter-top-line">
                            <span className="chapter-number">{label}</span>
                            <span className="chapter-meta">{metaParts.join(" · ")}</span>
                          </div>
                          {ch.title && <span className="chapter-title">{ch.title}</span>}
                        </div>
                      </div>
                      <span className="chapter-badge">
                        <BookOpen size={12} />
                        Read
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <aside className="detail-sidebar">
          <div className="sidebar-card">
            <h3 className="sidebar-heading">Available Languages</h3>
            <div className="sidebar-lang-grid" role="tablist" aria-label="Chapter language">
              {LANGUAGE_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  role="tab"
                  aria-selected={lang === opt.code}
                  className={`sidebar-lang-btn ${lang === opt.code ? "active" : ""}`}
                  onClick={() => setLang(opt.code)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="sidebar-card">
            <h3 className="sidebar-heading">Series Info</h3>
            <dl className="series-info-list">
              <div className="series-info-row">
                <dt>Status</dt>
                <dd>{manga.status}</dd>
              </div>
              {manga.year && (
                <div className="series-info-row">
                  <dt>Release</dt>
                  <dd>{manga.year}</dd>
                </div>
              )}
              <div className="series-info-row">
                <dt>Origin</dt>
                <dd>{manga.originalLanguage.toUpperCase()}</dd>
              </div>
            </dl>

            {manga.tags.length > 0 && (
              <div className="tag-list">
                {manga.tags.map((tag) => (
                  <span key={tag} className="tag-pill">
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>

            <div className="sidebar-card sidebar-share-row">
              <span className="sidebar-heading" style={{ margin: 0 }}>
                Share
              </span>
              <button type="button" className="share-button" onClick={handleShare}>
                {copied ? <Check size={15} /> : <Share2 size={15} />}
                <span>{copied ? "Copied" : "Copy Link"}</span>
              </button>
            </div>
          </aside>
        </div>
      </section>

      {recommendations.length > 0 && (
        <section className="recommendations-section">
          <h2 className="recommendations-title">{t("similarManga")}</h2>
          <div className="recommendations-row">
            {recommendations.map((item) => (
              <div key={item.id} className="rec-card-wrap">
                <MangaCard
                  manga={item}
                  isFavorite={isFavorite(item.id)}
                  onToggleFavorite={toggleFavorite}
                />
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
