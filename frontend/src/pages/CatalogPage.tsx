import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MangaCard } from "../components/MangaCard";
import { ShelfCarousel } from "../components/ShelfCarousel";
import { useFavorites } from "../hooks/useFavorites";
import { translateStatus, translateTag, useUiLang } from "../i18n";
import { apiUrl } from "../lib/api";
import type {
  CatalogCategory,
  GenreTag,
  HomeShelf,
  MangaStatusFilter,
  MangaSummary,
  PaginationMeta,
} from "../types/manga";

const PAGE_SIZE_OPTIONS = [20, 30, 48, 60] as const;
const DEFAULT_LIMIT = 30;
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

const SORT_OPTION_IDS: CatalogCategory[] = ["popular", "hits", "latest", "featured"];
const STATUS_OPTION_IDS: Array<"" | MangaStatusFilter> = ["", "ongoing", "completed", "hiatus"];

function parsePositiveInt(value: string | null, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function getPageNumbers(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const pages: Array<number | "ellipsis"> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) pages.push("ellipsis");
  for (let p = start; p <= end; p += 1) {
    pages.push(p);
  }
  if (end < total - 1) pages.push("ellipsis");
  pages.push(total);

  return pages;
}

export function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { isFavorite, toggleFavorite } = useFavorites();
  const { uiLang, t } = useUiLang();

  const sortOptions: Array<{ id: CatalogCategory; label: string }> = SORT_OPTION_IDS.map((id) => ({
    id,
    label:
      id === "popular"
        ? t("popular")
        : id === "hits"
          ? t("topRated")
          : id === "latest"
            ? t("latest")
            : t("featured"),
  }));

  const statusOptions: Array<{ id: "" | MangaStatusFilter; label: string }> =
    STATUS_OPTION_IDS.map((id) => ({
      id,
      label: id === "" ? t("all") : translateStatus(id, uiLang),
    }));

  const submittedQuery = searchParams.get("q")?.trim() ?? "";
  const categoryParam = searchParams.get("category") as CatalogCategory | null;
  const currentCategory: CatalogCategory = categoryParam || "popular";
  const isDiscover = searchParams.get("discover") === "1";
  const currentStatus = (searchParams.get("status") as MangaStatusFilter | "") || "";
  const currentGenre = searchParams.get("genre") ?? "";
  const currentLetter = searchParams.get("letter")?.toUpperCase() ?? "";
  const currentPage = parsePositiveInt(searchParams.get("page"), 1);
  const currentLimit = parsePositiveInt(searchParams.get("limit"), DEFAULT_LIMIT);

  const isHomeMode =
    !submittedQuery &&
    !categoryParam &&
    !isDiscover &&
    !currentStatus &&
    !currentGenre &&
    !currentLetter &&
    currentPage === 1 &&
    currentLimit === DEFAULT_LIMIT;

  const [genres, setGenres] = useState<GenreTag[]>([]);
  const [shelves, setShelves] = useState<HomeShelf[]>([]);
  const [mangaList, setMangaList] = useState<MangaSummary[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: currentPage,
    limit: currentLimit,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    fetch(apiUrl("/api/genres"), { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { data?: GenreTag[] } | null) => {
        if (json?.data) setGenres(json.data);
      })
      .catch(() => {
        // Optional metadata
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function loadContent() {
      setLoading(true);
      setError(null);

      try {
        if (isHomeMode) {
          const res = await fetch(apiUrl("/api/home"), { signal: controller.signal });
          if (!res.ok) throw new Error("Could not load home shelves.");
          const json = (await res.json()) as { data: HomeShelf[] };
          setShelves(json.data);
          return;
        }

        const params = new URLSearchParams();
        if (submittedQuery) params.set("q", submittedQuery);
        if (currentCategory !== "popular") params.set("category", currentCategory);
        if (currentStatus) params.set("status", currentStatus);
        if (currentGenre) params.set("genre", currentGenre);
        if (currentLetter) params.set("letter", currentLetter);
        params.set("page", String(currentPage));
        params.set("limit", String(currentLimit));

        const response = await fetch(apiUrl(`/api/manga?${params.toString()}`), {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error("Could not load manga catalog.");
        }

        const json = (await response.json()) as {
          data: MangaSummary[];
          pagination?: PaginationMeta;
        };
        setMangaList(json.data);
        setPagination(
          json.pagination ?? {
            page: currentPage,
            limit: currentLimit,
            total: json.data.length,
            totalPages: 1,
          }
        );
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setError("Failed to connect to the server. Make sure the backend is running.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadContent();
    return () => controller.abort();
  }, [
    isHomeMode,
    submittedQuery,
    currentCategory,
    currentStatus,
    currentGenre,
    currentLetter,
    currentPage,
    currentLimit,
  ]);

  function updateParams(overrides: {
    q?: string;
    category?: CatalogCategory;
    discover?: boolean;
    status?: string;
    genre?: string;
    letter?: string;
    page?: number;
    limit?: number;
  }) {
    const next = new URLSearchParams();
    const q = overrides.q !== undefined ? overrides.q : submittedQuery;
    const category = overrides.category !== undefined ? overrides.category : currentCategory;
    const discover = overrides.discover !== undefined ? overrides.discover : isDiscover;
    const status = overrides.status !== undefined ? overrides.status : currentStatus;
    const genre = overrides.genre !== undefined ? overrides.genre : currentGenre;
    const letter = overrides.letter !== undefined ? overrides.letter : currentLetter;
    const page = overrides.page !== undefined ? overrides.page : currentPage;
    const limit = overrides.limit !== undefined ? overrides.limit : currentLimit;

    if (q) next.set("q", q);
    if (discover) next.set("discover", "1");
    if (category && category !== "popular") next.set("category", category);
    if (status) next.set("status", status);
    if (genre) next.set("genre", genre);
    if (letter) next.set("letter", letter);
    if (page > 1) next.set("page", String(page));
    if (limit !== DEFAULT_LIMIT) next.set("limit", String(limit));

    setSearchParams(next);
  }

  function handlePageChange(nextPage: number) {
    if (nextPage < 1 || nextPage > pagination.totalPages || nextPage === currentPage) {
      return;
    }
    updateParams({ page: nextPage });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (isHomeMode) {
    return (
      <main className="catalog">
        {error && <p className="feedback error">{error}</p>}

        {loading && (
          <div className="home-shelves">
            {Array.from({ length: 3 }).map((_, sIdx) => (
              <section key={sIdx} className="shelf-section">
                <div className="skeleton-line short" style={{ width: "180px", height: "18px", marginBottom: "14px" }} />
                <div className="shelf-row">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="shelf-card-wrap skeleton">
                      <div className="cover-wrapper" />
                      <div className="skeleton-line" />
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {!loading && !error && (
          <div className="home-shelves">
            {shelves.map((shelf) => (
              <ShelfCarousel
                key={shelf.id}
                shelf={shelf}
                isFavorite={isFavorite}
                onToggleFavorite={toggleFavorite}
              />
            ))}
          </div>
        )}
      </main>
    );
  }

  const hasFilters = Boolean(currentStatus || currentGenre || currentLetter);
  const showFilterBar = isDiscover || hasFilters || Boolean(submittedQuery);

  const pageNumbers = getPageNumbers(pagination.page, pagination.totalPages);

  return (
    <main className="catalog">
      {showFilterBar && (
        <section className="discover-bar" aria-label={t("discover")}>
          {!submittedQuery && (
            <div className="filter-group">
              <label className="filter-label" htmlFor="sort-select">
                {t("category")}
              </label>
              <select
                id="sort-select"
                className="filter-select"
                value={currentCategory}
                onChange={(e) =>
                  updateParams({
                    category: e.target.value as CatalogCategory,
                    discover: true,
                    page: 1,
                  })
                }
              >
                {sortOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="filter-group">
            <span className="filter-label">{t("status")}</span>
            <div className="lang-tabs" role="group" aria-label={t("status")}>
              {statusOptions.map((opt) => (
                <button
                  key={opt.id || "all"}
                  type="button"
                  className={`lang-tab ${currentStatus === opt.id ? "active" : ""}`}
                  onClick={() => updateParams({ status: opt.id, page: 1 })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="filter-group">
            <label className="filter-label" htmlFor="genre-select">
              {t("genre")}
            </label>
            <select
              id="genre-select"
              className="filter-select"
              value={currentGenre}
              onChange={(e) => updateParams({ genre: e.target.value, page: 1 })}
            >
              <option value="">{t("allGenres")}</option>
              {genres.map((g) => (
                <option key={g.id} value={g.id}>
                  {translateTag(g.name, uiLang)}
                </option>
              ))}
            </select>
          </div>

          {!submittedQuery && (
            <div className="filter-group">
              <label className="filter-label" htmlFor="letter-select">
                {t("letter")}
              </label>
              <select
                id="letter-select"
                className="filter-select"
                value={currentLetter}
                onChange={(e) => updateParams({ letter: e.target.value, page: 1 })}
              >
                <option value="">A–Z</option>
                {LETTERS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          )}

          {hasFilters && (
            <button
              type="button"
              className="clear-filters-btn"
              onClick={() =>
                updateParams({ status: "", genre: "", letter: "", page: 1 })
              }
            >
              <X size={14} />
              <span>{t("clearFilters")}</span>
            </button>
          )}
        </section>
      )}

      <div className="catalog-header">
        <div className="catalog-controls" style={{ marginLeft: "auto" }}>
          <div className="size-control" aria-label={t("show")}>
            <span className="size-label">{t("show")}</span>
            <div className="lang-tabs" role="group" aria-label={t("show")}>
              {PAGE_SIZE_OPTIONS.map((size) => (
                <button
                  key={size}
                  type="button"
                  className={`lang-tab ${currentLimit === size ? "active" : ""}`}
                  onClick={() => updateParams({ limit: size, page: 1 })}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          {submittedQuery && (
            <button
              type="button"
              className="clear-button"
              onClick={() => setSearchParams({})}
            >
              {t("backToHome")}
            </button>
          )}
        </div>
      </div>

      {error && <p className="feedback error">{error}</p>}

      {loading && (
        <div className="manga-grid">
          {Array.from({ length: currentLimit }).map((_, i) => (
            <div key={i} className="manga-card skeleton">
              <div className="cover-wrapper" />
              <div className="skeleton-line" />
            </div>
          ))}
        </div>
      )}

      {!loading && !error && mangaList.length === 0 && (
        <p className="feedback">
          {submittedQuery
            ? uiLang === "es"
              ? `No se encontraron mangas para "${submittedQuery}".`
              : `No manga found for "${submittedQuery}".`
            : uiLang === "es"
              ? "No hay mangas que coincidan con esos filtros."
              : "No manga matched those filters."}
        </p>
      )}

      {!loading && !error && mangaList.length > 0 && (
        <>
          <div className="manga-grid">
            {mangaList.map((manga, index) => (
              <MangaCard
                key={manga.id}
                manga={manga}
                isFavorite={isFavorite(manga.id)}
                onToggleFavorite={toggleFavorite}
                rank={
                  currentCategory === "ranking" && !submittedQuery
                    ? (pagination.page - 1) * pagination.limit + index + 1
                    : undefined
                }
              />
            ))}
          </div>

          {pagination.totalPages > 1 && (
            <nav className="pagination-bar" aria-label="Catalog pagination">
              <button
                type="button"
                className="page-button"
                disabled={pagination.page <= 1}
                onClick={() => handlePageChange(pagination.page - 1)}
              >
                <ChevronLeft size={16} />
                <span>{t("prev")}</span>
              </button>

              <div className="page-numbers">
                {pageNumbers.map((item, idx) =>
                  item === "ellipsis" ? (
                    <span key={`e-${idx}`} className="page-ellipsis">
                      ...
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      className={`page-button number ${
                        item === pagination.page ? "active" : ""
                      }`}
                      onClick={() => handlePageChange(item)}
                      aria-current={item === pagination.page ? "page" : undefined}
                    >
                      {item}
                    </button>
                  )
                )}
              </div>

              <button
                type="button"
                className="page-button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => handlePageChange(pagination.page + 1)}
              >
                <span>{t("next")}</span>
                <ChevronRight size={16} />
              </button>
            </nav>
          )}
        </>
      )}
    </main>
  );
}
