import { Heart } from "lucide-react";
import { Link } from "react-router-dom";
import { useUiLang } from "../i18n";
import { apiUrl } from "../lib/api";
import type { MangaSummary } from "../types/manga";

interface MangaCardProps {
  manga: MangaSummary;
  isFavorite: boolean;
  onToggleFavorite: (manga: MangaSummary) => void;
  rank?: number;
}

export function MangaCard({
  manga,
  isFavorite,
  onToggleFavorite,
  rank,
}: MangaCardProps) {
  const { t } = useUiLang();

  function handleFavoriteClick(e: React.MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    e.stopPropagation();
    onToggleFavorite(manga);
  }

  const favLabel = isFavorite ? t("removeFromFavorites") : t("addToFavorites");

  return (
    <Link to={`/manga/${manga.id}`} className="manga-card">
      <div className="cover-wrapper">
        {manga.coverUrl ? (
          <img
            className="manga-cover"
            src={apiUrl(manga.coverUrl)}
            alt={manga.title}
            loading="lazy"
          />
        ) : (
          <div className="cover-fallback">{t("noCover")}</div>
        )}

        {typeof rank === "number" && (
          <span className="rank-badge">#{rank}</span>
        )}

        <button
          type="button"
          className={`card-fav-button ${isFavorite ? "active" : ""}`}
          onClick={handleFavoriteClick}
          aria-label={favLabel}
          title={favLabel}
        >
          <Heart size={15} fill={isFavorite ? "currentColor" : "none"} />
        </button>
      </div>

      <div className="card-info">
        <h2 className="manga-title" title={manga.title}>
          {manga.title}
        </h2>
      </div>
    </Link>
  );
}
