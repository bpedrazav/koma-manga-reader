import { ArrowLeft, Heart } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { MangaCard } from "../components/MangaCard";
import { useFavorites } from "../hooks/useFavorites";

export function FavoritesPage() {
  const navigate = useNavigate();
  const { favorites, isFavorite, toggleFavorite } = useFavorites();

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
            <span>Back</span>
          </button>
          <h1 className="catalog-title">
            Favorites {favorites.length > 0 && `(${favorites.length})`}
          </h1>
          <p className="catalog-subtitle">
            Your favorites lectures saved here for quick access.
          </p>
        </div>
      </div>

      {favorites.length === 0 ? (
        <div className="empty-favorites">
          <Heart size={36} />
          <p>You haven&apos;t added any favorites yet.</p>
          <Link to="/" className="search-button">
            Browse Catalog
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
