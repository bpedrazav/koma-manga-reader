import { ArrowLeft, ArrowUpDown, BookOpen, ExternalLink, Heart } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useFavorites } from "../hooks/useFavorites";
import type { ChapterSummary, MangaDetail } from "../types/manga";

const LANGUAGE_OPTIONS = [
  { code: "en", label: "English" },
  { code: "es", label: "Español" },
  { code: "es-la", label: "Español (LA)" },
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

export function MangaDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { isFavorite, toggleFavorite } = useFavorites();

  const [manga, setManga] = useState<MangaDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(true);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [chapters, setChapters] = useState<ChapterSummary[]>([]);
  const [chaptersLoading, setChaptersLoading] = useState(true);
  const [lang, setLang] = useState<string>("en");
  const [order, setOrder] = useState<"desc" | "asc">("desc");
  const [showFullDesc, setShowFullDesc] = useState(false);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();

    async function loadDetail() {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const res = await fetch(`/api/manga/${encodeURIComponent(id!)}`, {
          signal: controller.signal,
        });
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
  }, [id]);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();

    async function loadChapters() {
      setChaptersLoading(true);
      try {
        const params = new URLSearchParams({ lang, order });
        const res = await fetch(
          `/api/manga/${encodeURIComponent(id!)}/chapters?${params.toString()}`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error("Failed to load chapters.");
        const json = (await res.json()) as { data: ChapterSummary[] };
        setChapters(json.data);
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

  if (detailLoading) {
    return (
      <main className="detail-page">
        <button type="button" className="back-button" onClick={() => navigate(-1)}>
          <ArrowLeft size={16} />
          <span>Back</span>
        </button>
        <p className="feedback">Loading manga...</p>
      </main>
    );
  }

  if (detailError || !manga) {
    return (
      <main className="detail-page">
        <button type="button" className="back-button" onClick={() => navigate(-1)}>
          <ArrowLeft size={16} />
          <span>Back</span>
        </button>
        <p className="feedback error">{detailError ?? "Manga not found."}</p>
      </main>
    );
  }

  const longDescription = manga.description.length > 320;
  const displayedDescription =
    longDescription && !showFullDesc
      ? `${manga.description.slice(0, 320).trimEnd()}...`
      : manga.description;

  return (
    <main className="detail-page">
      <div className="detail-hero">
        {manga.coverUrl && (
          <div
            className="detail-backdrop"
            style={{ backgroundImage: `url(${manga.coverUrl})` }}
            aria-hidden="true"
          />
        )}

        <div className="detail-hero-inner">
          <button type="button" className="back-button" onClick={() => navigate(-1)}>
            <ArrowLeft size={16} />
            <span>Back</span>
          </button>

          <div className="detail-layout">
            <div className="detail-cover-wrap">
              {manga.coverUrl ? (
                <img
                  className="manga-cover"
                  src={manga.coverUrl}
                  alt={manga.title}
                />
              ) : (
                <div className="cover-fallback">No Cover</div>
              )}
            </div>

            <div className="detail-info">
              <div className="detail-meta-row">
                <span className="detail-status">{manga.status}</span>
                {manga.year && <span>{manga.year}</span>}
                {manga.author && <span>By {manga.author}</span>}
              </div>

              <h1 className="detail-title">{manga.title}</h1>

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
              </div>

              {manga.tags.length > 0 && (
                <div className="tag-list">
                  {manga.tags.map((tag) => (
                    <span key={tag} className="tag-pill">
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              {manga.description && (
                <div className="detail-description">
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
            </div>
          </div>
        </div>
      </div>

      <section className="chapters-section">
        <div className="chapters-toolbar">
          <h2 className="chapters-heading">
            Chapters {!chaptersLoading && `(${chapters.length})`}
          </h2>

          <div className="chapters-controls">
            <div className="lang-tabs" role="tablist" aria-label="Chapter language">
              {LANGUAGE_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  role="tab"
                  aria-selected={lang === opt.code}
                  className={`lang-tab ${lang === opt.code ? "active" : ""}`}
                  onClick={() => setLang(opt.code)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="sort-button"
              onClick={() => setOrder((prev) => (prev === "desc" ? "asc" : "desc"))}
            >
              <ArrowUpDown size={14} />
              <span>{order === "desc" ? "Newest" : "Oldest"}</span>
            </button>
          </div>
        </div>

        {chaptersLoading ? (
          <p className="feedback">Loading chapters...</p>
        ) : chapters.length === 0 ? (
          <p className="feedback">
            No chapters available in this language. Try switching to another language above.
          </p>
        ) : (
          <div className="chapter-list">
            {chapters.map((ch) => {
              const label = ch.chapter ? `Ch. ${ch.chapter}` : "Oneshot";
              const metaParts = [
                ch.scanlationGroup,
                ch.pages > 0 ? `${ch.pages} pages` : null,
                formatDate(ch.publishedAt),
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
                    <div className="chapter-main">
                      <span className="chapter-number">{label}</span>
                      {ch.title && <span className="chapter-title">{ch.title}</span>}
                    </div>
                    <div className="chapter-side">
                      <span className="chapter-meta">{metaParts.join(" · ")}</span>
                      <span className="chapter-badge external">
                        <ExternalLink size={12} />
                        External
                      </span>
                    </div>
                  </a>
                );
              }

              return (
                <button
                  key={ch.id}
                  type="button"
                  className="chapter-row"
                  title="Reader coming in next step"
                >
                  <div className="chapter-main">
                    <span className="chapter-number">{label}</span>
                    {ch.title && <span className="chapter-title">{ch.title}</span>}
                  </div>
                  <div className="chapter-side">
                    <span className="chapter-meta">{metaParts.join(" · ")}</span>
                    <span className="chapter-badge">
                      <BookOpen size={12} />
                      Read
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
