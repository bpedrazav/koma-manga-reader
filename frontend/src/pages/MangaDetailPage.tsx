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
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { MangaCard } from "../components/MangaCard";
import { useFavorites } from "../hooks/useFavorites";
import { useReadingHistory } from "../hooks/useReadingHistory";
import {
  translateOriginLanguage,
  translateStatus,
  translateTag,
  useUiLang,
} from "../i18n";
import { apiUrl } from "../lib/api";
import type { ChapterFeedResult, ChapterSummary, MangaDetail, MangaSummary } from "../types/manga";

function formatDate(isoDate: string, uiLang: "en" | "es"): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(uiLang === "es" ? "es-ES" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatNumberLabel(chapter: string | null | undefined, oneshotLabel: string): string {
  if (!chapter) return oneshotLabel;
  const num = Number(chapter);
  if (Number.isInteger(num) && num >= 0 && num < 1000) {
    return `#${String(num).padStart(3, "0")}`;
  }
  return `#${chapter}`;
}

function normalizeChapterId(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function normalizeLangTab(raw?: string | null): "en" | "es" | "all" | null {
  if (!raw) return null;
  const lower = raw.trim().toLowerCase();
  if (lower === "es" || lower === "es-la") return "es";
  if (lower === "en") return "en";
  if (lower === "all") return "all";
  return null;
}

export function MangaDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { isFavorite, toggleFavorite } = useFavorites();
  const { getProgress } = useReadingHistory();
  const { uiLang, t } = useUiLang();
  const progress = id ? getProgress(id) : undefined;
  const userPickedLangRef = useRef(false);

  const languageOptions = [
    { code: "en", label: "English" },
    { code: "es", label: "Español" },
    { code: "all", label: t("all") },
  ] as const;

  const [manga, setManga] = useState<MangaDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(true);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [chapters, setChapters] = useState<ChapterSummary[]>([]);
  const [chaptersLoading, setChaptersLoading] = useState(true);
  const [lang, setLang] = useState<string>(() => {
    const historyLang = normalizeLangTab(progress?.lastLang);
    if (historyLang) return historyLang;
    try {
      const saved = localStorage.getItem("koma:chapter-lang");
      if (saved === "es" || saved === "all" || saved === "en") return saved;
    } catch {
      // Ignore storage errors
    }
    return uiLang;
  });

  useEffect(() => {
    userPickedLangRef.current = false;
  }, [id]);

  useEffect(() => {
    if (userPickedLangRef.current) return;
    const preferred = normalizeLangTab(progress?.lastLang);
    if (preferred && preferred !== lang) {
      setLang(preferred);
    }
  }, [id, progress?.lastLang, lang]);

  function handleSelectLang(nextLang: "en" | "es" | "all") {
    userPickedLangRef.current = true;
    setLang(nextLang);
    try {
      localStorage.setItem("koma:chapter-lang", nextLang);
    } catch {
      // Ignore storage errors
    }
  }
  const [fallbackInfo, setFallbackInfo] = useState<{ from: string; to: string } | null>(null);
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
    if (uiLang !== "es" || !manga?.id || !manga.description || !manga.descriptionNeedsTranslation) {
      return;
    }
    const cacheKey = `koma:desc-es:${manga.id}`;
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        setManga((prev) =>
          prev && prev.id === manga.id
            ? { ...prev, description: cached, descriptionNeedsTranslation: false }
            : prev
        );
        return;
      }
    } catch {
      // Ignore storage errors
    }

    const controller = new AbortController();
    const snippet =
      manga.description.length > 1500
        ? `${manga.description.slice(0, 1500)}...`
        : manga.description;
    const targetId = manga.id;
    const originalText = manga.description;

    fetch(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=es&dt=t&q=${encodeURIComponent(snippet)}`,
      { signal: controller.signal }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((json: unknown) => {
        if (!Array.isArray(json) || !Array.isArray(json[0])) return;
        const translated = (json[0] as Array<[string?]>)
          .map((part) => part?.[0] ?? "")
          .join("")
          .trim();
        if (
          !translated ||
          translated.toLowerCase() === originalText.trim().toLowerCase()
        ) {
          return;
        }
        try {
          sessionStorage.setItem(cacheKey, translated);
        } catch {
          // Ignore storage errors
        }
        setManga((prev) =>
          prev && prev.id === targetId
            ? { ...prev, description: translated, descriptionNeedsTranslation: false }
            : prev
        );
      })
      .catch(() => {
        // Keep original text on browser network error
      });

    return () => controller.abort();
  }, [uiLang, manga?.id, manga?.description, manga?.descriptionNeedsTranslation]);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();

    async function loadChapters() {
      setChaptersLoading(true);
      setFallbackInfo(null);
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
          setFallbackInfo({
            from: json.fallbackFrom.toUpperCase(),
            to: json.activeLanguage.toUpperCase(),
          });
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
            <span>{t("back")}</span>
          </Link>
          <p className="feedback">{t("loadingManga")}</p>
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
            <span>{t("back")}</span>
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

  const progressChapterNorm = progress ? normalizeChapterId(progress.lastChapterId) : "";
  const progressLang = progress
    ? normalizeLangTab(progress.lastLang) ?? progress.lastLang ?? lang
    : lang;
  const matchedResumeChapter = progress
    ? chapters.find(
        (ch) =>
          !ch.externalUrl &&
          (ch.id === progress.lastChapterId ||
            normalizeChapterId(ch.id) === progressChapterNorm ||
            (lang === progressLang &&
              progress.lastChapterNumber !== null &&
              ch.chapter !== null &&
              Number(ch.chapter) === Number(progress.lastChapterNumber)))
      )
    : undefined;

  const readChapterSet = new Set(progress?.readChapters ?? []);
  const fallbackNote = fallbackInfo
    ? uiLang === "es"
      ? `No hay capítulos en ${fallbackInfo.from} — mostrando ${fallbackInfo.to}.`
      : `No chapters in ${fallbackInfo.from} — showing ${fallbackInfo.to} instead.`
    : null;

  const heroCtaTarget = progress
    ? {
        id:
          lang === progressLang
            ? matchedResumeChapter?.id ?? progress.lastChapterId
            : progress.lastChapterId,
        label: `${t("resume")} ${formatNumberLabel(
          lang === progressLang
            ? matchedResumeChapter?.chapter ?? progress.lastChapterNumber
            : progress.lastChapterNumber,
          t("oneshot")
        )}`,
        lang: progressLang,
        chapters: lang === progressLang ? chapters : [],
        chapterNumber:
          lang === progressLang
            ? matchedResumeChapter?.chapter ?? progress.lastChapterNumber
            : progress.lastChapterNumber,
      }
    : firstReadableChapter
      ? {
          id: firstReadableChapter.id,
          label: `${t("read")} ${formatNumberLabel(firstReadableChapter.chapter, t("oneshot"))}`,
          lang,
          chapters,
          chapterNumber: firstReadableChapter.chapter,
        }
      : null;

  return (
    <main className="detail-page">
      <div className="detail-top-bar">
        <Link to="/" className="back-button">
          <ArrowLeft size={15} />
          <span>{t("back")}</span>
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
              <div className="cover-fallback">{t("noCover")}</div>
            )}
          </div>

          <div className="detail-info">
            <h1 className="detail-title">{manga.title}</h1>

            <div className="detail-meta-row">
              {manga.author && <span className="detail-author">{manga.author}</span>}
              <span className="detail-status">{translateStatus(manga.status, uiLang)}</span>
              {manga.year && <span>{manga.year}</span>}
            </div>

            {manga.description && (
              <div className="detail-description">
                <p className="synopsis-label">{t("overview")}</p>
                <p>{displayedDescription}</p>
                {longDescription && (
                  <button
                    type="button"
                    className="text-link-button"
                    onClick={() => setShowFullDesc((prev) => !prev)}
                  >
                    {showFullDesc ? t("showLess") : t("showMore")}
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
                  {isFavorite(manga.id) ? t("inFavorites") : t("addToFavorites")}
                </span>
              </button>

              {heroCtaTarget && (
                <Link
                  to={`/read/${encodeURIComponent(heroCtaTarget.id)}`}
                  state={{
                    chapters: heroCtaTarget.chapters,
                    mangaId: manga.id,
                    mangaTitle: manga.title,
                    mangaCoverUrl: manga.coverUrl,
                    mangaStatus: manga.status,
                    chapterNumber: heroCtaTarget.chapterNumber,
                    lang: heroCtaTarget.lang,
                  }}
                  className="read-first-cta"
                >
                  <BookOpen size={16} />
                  <span>{heroCtaTarget.label}</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="chapters-wrapper">
        <div className="chapters-toolbar">
          <h2 className="chapters-heading">
            {t("chapterList")} {!chaptersLoading && `(${chapters.length})`}
          </h2>

          <button
            type="button"
            className="sort-button"
            onClick={() => setOrder((prev) => (prev === "desc" ? "asc" : "desc"))}
            title={order === "desc" ? t("newest") : t("oldest")}
          >
            <ArrowUpDown size={15} />
            <span>{order === "desc" ? t("newest") : t("oldest")}</span>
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
            <p className="feedback">{t("noChaptersAvailable")}</p>
          ) : (
            <div className="chapter-scroll-box">
              <div className="chapter-list">
                {chapters.map((ch) => {
                  const label = formatNumberLabel(ch.chapter, t("oneshot"));
                  const thumb = ch.thumbnailUrl ?? manga.coverUrl;
                  const metaParts = [
                    formatDate(ch.publishedAt, uiLang),
                    ch.pages > 0 ? `${ch.pages}p` : null,
                    lang === "all" ? ch.language.toUpperCase() : null,
                  ].filter(Boolean);

                  const isLastRead = Boolean(
                    progress &&
                      (ch.id === progress.lastChapterId ||
                        normalizeChapterId(ch.id) === progressChapterNorm ||
                        (progress.lastChapterNumber !== null &&
                          ch.chapter !== null &&
                          Number(ch.chapter) === Number(progress.lastChapterNumber)))
                  );
                  const chKey = ch.chapter?.trim()
                    ? `ch:${ch.chapter.trim()}`
                    : `id:${ch.id}`;
                  const isRead = isLastRead || readChapterSet.has(chKey);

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
                          {t("external")}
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
                        mangaCoverUrl: manga.coverUrl,
                        mangaStatus: manga.status,
                        chapterNumber: ch.chapter,
                        lang,
                      }}
                      className={`chapter-row${isLastRead ? " last-read" : isRead ? " is-read" : ""}`}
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
                      <span className={`chapter-badge${isLastRead ? " current" : ""}`}>
                        <BookOpen size={12} />
                        {isLastRead ? t("lastRead") : t("read")}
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
            <h3 className="sidebar-heading">{t("availableLanguages")}</h3>
            <div className="sidebar-lang-grid" role="tablist" aria-label={t("availableLanguages")}>
              {languageOptions.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  role="tab"
                  aria-selected={lang === opt.code}
                  className={`sidebar-lang-btn ${lang === opt.code ? "active" : ""}`}
                  onClick={() => handleSelectLang(opt.code)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="sidebar-card">
            <h3 className="sidebar-heading">{t("seriesInfo")}</h3>
            <dl className="series-info-list">
              <div className="series-info-row">
                <dt>{t("status")}</dt>
                <dd>{translateStatus(manga.status, uiLang)}</dd>
              </div>
              {manga.year && (
                <div className="series-info-row">
                  <dt>{t("release")}</dt>
                  <dd>{manga.year}</dd>
                </div>
              )}
              <div className="series-info-row">
                <dt>{t("origin")}</dt>
                <dd>{translateOriginLanguage(manga.originalLanguage, uiLang)}</dd>
              </div>
            </dl>

            {manga.tags.length > 0 && (
              <div className="tag-list">
                {manga.tags.map((tag) => (
                  <span key={tag} className="tag-pill">
                    {translateTag(tag, uiLang)}
                  </span>
                ))}
              </div>
            )}
          </div>

            <div className="sidebar-card sidebar-share-row">
              <span className="sidebar-heading" style={{ margin: 0 }}>
                {t("share")}
              </span>
              <button type="button" className="share-button" onClick={handleShare}>
                {copied ? <Check size={15} /> : <Share2 size={15} />}
                <span>{copied ? t("copied") : t("copyLink")}</span>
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
