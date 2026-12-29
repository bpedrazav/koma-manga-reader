import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef } from "react";
import { Link } from "react-router-dom";
import { translateShelfTitle, useUiLang } from "../i18n";
import type { HomeShelf, MangaSummary } from "../types/manga";
import { MangaCard } from "./MangaCard";

interface ShelfCarouselProps {
  shelf: HomeShelf;
  isFavorite: (id: string) => boolean;
  onToggleFavorite: (manga: MangaSummary) => void;
}

export function ShelfCarousel({
  shelf,
  isFavorite,
  onToggleFavorite,
}: ShelfCarouselProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  const { uiLang, t } = useUiLang();
  const title = translateShelfTitle(shelf.id, shelf.title, uiLang);

  function scrollShelf(direction: "left" | "right") {
    const el = rowRef.current;
    if (!el) return;
    const distance = Math.max(340, el.clientWidth * 0.78);
    el.scrollBy({
      left: direction === "right" ? distance : -distance,
      behavior: "smooth",
    });
  }

  return (
    <section className="shelf-section">
      <div className="shelf-header">
        <h2 className="shelf-title">{title}</h2>
        <div className="shelf-header-right">
          <div className="shelf-arrows">
            <button
              type="button"
              className="shelf-arrow-btn"
              onClick={() => scrollShelf("left")}
              aria-label={`Scroll ${title} left`}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="shelf-arrow-btn"
              onClick={() => scrollShelf("right")}
              aria-label={`Scroll ${title} right`}
            >
              <ChevronRight size={16} />
            </button>
          </div>
          <Link to={shelf.viewAllTo} className="shelf-view-all">
            <span>{t("viewAll")}</span>
            <ChevronRight size={15} />
          </Link>
        </div>
      </div>

      <div ref={rowRef} className="shelf-row">
        {shelf.items.map((manga, idx) => (
          <div key={manga.id} className="shelf-card-wrap">
            <MangaCard
              manga={manga}
              isFavorite={isFavorite(manga.id)}
              onToggleFavorite={onToggleFavorite}
              rank={shelf.id === "popular" ? idx + 1 : undefined}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
