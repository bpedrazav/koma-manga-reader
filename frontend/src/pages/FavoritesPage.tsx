import { ArrowLeft, Heart } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { MangaCard } from "../components/MangaCard";
import { useFavorites } from "../hooks/useFavorites";
import { useUiLang } from "../i18n";

export function FavoritesPage() {
  const navigate = useNavigate();
  const { favorites, isFavorite, toggleFavorite } = useFavorites();
  const { t } = useUiLang();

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
            {t("favorites")} {favorites.length > 0 && `(${favorites.length})`}
          </h1>
          <p className="catalog-subtitle">{t("favoritesSubtitle")}</p>
        </div>
      </div>

      {favorites.length === 0 ? (
        <div className="empty-favorites">
          <Heart size={36} />
          <p>{t("noFavoritesYet")}</p>
          <Link to="/" className="search-button">
            {t("browseCatalog")}
          </Link>
        </div>
      ) : (
        <div className="manga-grid">
          {favorites.map((manga) => (
            <MangaCard
              key={manga.id}
              manga={manga}
              isFavorite={isFavorite(manga.id)}
              onToggleFavorite={toggleFavorite}
            />
          ))}
        </div>
      )}
    </main>
  );
}
