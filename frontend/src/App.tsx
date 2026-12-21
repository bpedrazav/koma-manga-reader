import { Search, User, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Link,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import "./App.css";
import { useFavorites } from "./hooks/useFavorites";
import { CatalogPage } from "./pages/CatalogPage";
import { FavoritesPage } from "./pages/FavoritesPage";
import { MangaDetailPage } from "./pages/MangaDetailPage";
import { ReaderPage } from "./pages/ReaderPage";

export function App() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { favorites } = useFavorites();

  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [searchOpen, setSearchOpen] = useState(Boolean(searchParams.get("q")));
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const q = searchParams.get("q") ?? "";
    setQuery(q);
    if (q) setSearchOpen(true);
  }, [searchParams]);

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus();
    }
  }, [searchOpen]);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = query.trim();
    navigate(trimmed ? `/?q=${encodeURIComponent(trimmed)}` : "/");
  }

  function handleReset() {
    setQuery("");
    setSearchOpen(false);
    navigate("/");
  }

  function handleCloseSearch() {
    setQuery("");
    setSearchOpen(false);
    if (searchParams.get("q")) {
      navigate("/");
    }
  }

  const isCatalog = location.pathname === "/";
  const isReader = location.pathname.startsWith("/read/");
  const activeCategory = isCatalog ? searchParams.get("category") ?? "" : "";
  const isDiscover = isCatalog && searchParams.get("discover") === "1";
  const isFavorites = location.pathname === "/favorites";

  return (
    <div className="app">
      {!isReader && (
        <header className="navbar">
        <div className="navbar-inner">
          <div className="navbar-left">
            <button type="button" className="brand" onClick={handleReset}>
              KOMA
            </button>

            <nav className="nav-links" aria-label="Main navigation">
              <Link
                to="/?category=latest"
                className={`nav-link ${activeCategory === "latest" && !isDiscover ? "active" : ""}`}
              >
                Latest
              </Link>
              <Link
                to="/?category=featured"
                className={`nav-link ${activeCategory === "featured" && !isDiscover ? "active" : ""}`}
              >
                Featured
              </Link>
              <Link
                to="/?category=ranking"
                className={`nav-link ${activeCategory === "ranking" && !isDiscover ? "active" : ""}`}
              >
                Ranking
              </Link>
              <Link
                to="/?discover=1"
                className={`nav-link ${isDiscover ? "active" : ""}`}
              >
                Discover
              </Link>
              <Link
                to="/favorites"
                className={`nav-link ${isFavorites ? "active" : ""}`}
              >
                <span>Favorites</span>
                {favorites.length > 0 && (
                  <span className="fav-count">{favorites.length}</span>
                )}
              </Link>
            </nav>
          </div>

          <div className="navbar-right">
            {searchOpen ? (
              <form className="nav-search-form" onSubmit={handleSubmit}>
                <Search size={16} className="nav-search-icon" />
                <input
                  ref={searchInputRef}
                  className="nav-search-input"
                  type="text"
                  placeholder="Search manga..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <button
                  type="button"
                  className="nav-search-close"
                  onClick={handleCloseSearch}
                  aria-label="Close search"
                >
                  <X size={16} />
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="nav-icon-button"
                onClick={() => setSearchOpen(true)}
                aria-label="Open search"
                title="Search"
              >
                <Search size={19} />
              </button>
            )}

            <div className="navbar-actions">
              <button type="button" className="profile-button">
                <User size={16} />
                <span>Sign In</span>
              </button>
              <button type="button" className="profile-button">
                <span>Log In</span>
              </button>
            </div>
          </div>
        </div>
        </header>
      )}

      <Routes>
        <Route path="/" element={<CatalogPage />} />
        <Route path="/favorites" element={<FavoritesPage />} />
        <Route path="/manga/:id" element={<MangaDetailPage />} />
        <Route path="/read/:chapterId" element={<ReaderPage />} />
      </Routes>
    </div>
  );
}

export default App;
