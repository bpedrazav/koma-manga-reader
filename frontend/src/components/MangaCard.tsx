import { Heart } from "lucide-react";
import { Link } from "react-router-dom";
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
  function handleFavoriteClick(e: React.MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    e.stopPropagation();
    onToggleFavorite(manga);
  }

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
          <div className="cover-fallback">No Cover</div>
        )}

        {typeof rank === "number" && (
          <span className="rank-badge">#{rank}</span>
        )}

        <button
          type="button"
          className={`card-fav-button ${isFavorite ? "active" : ""}`}
          onClick={handleFavoriteClick}
          aria-label={isFavorite ? "Remove from favorites" : "Add to favorites"}
          title={isFavorite ? "Remove from favorites" : "Add to favorites"}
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
