import { Search, Settings, User, X } from "lucide-react";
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
import { useAuth } from "./hooks/useAuth";
import { useFavorites } from "./hooks/useFavorites";
import { useUiLang } from "./i18n";
import { APP_VERSION } from "./lib/version";
import { AuthPage } from "./pages/AuthPage";
import { CatalogPage } from "./pages/CatalogPage";
import { FavoritesPage } from "./pages/FavoritesPage";
import { MangaDetailPage } from "./pages/MangaDetailPage";
import { ReaderPage } from "./pages/ReaderPage";
import { SettingsPage } from "./pages/SettingsPage";

const THEME_STORAGE_KEY = "koma_theme";

export function App() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { favorites } = useFavorites();
  const { user, loading: authLoading } = useAuth();
  const { t } = useUiLang();

  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [searchOpen, setSearchOpen] = useState(Boolean(searchParams.get("q")));
  const [theme, setTheme] = useState<"dark" | "light">(() =>
    localStorage.getItem(THEME_STORAGE_KEY) === "light" ? "light" : "dark"
  );
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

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
  const hideChrome =
    location.pathname.startsWith("/read/") || location.pathname === "/auth";
  const activeCategory = isCatalog ? searchParams.get("category") ?? "" : "";
  const isDiscover = isCatalog && searchParams.get("discover") === "1";
  const isHome =
    isCatalog &&
    !activeCategory &&
    !isDiscover &&
    !searchParams.get("q") &&
    !searchParams.get("status") &&
    !searchParams.get("genre") &&
    !searchParams.get("letter");
  const isFavorites = location.pathname === "/favorites";
  const isSettings = location.pathname === "/settings";

  return (
    <div className="app">
      {!hideChrome && (
        <header className="navbar">
          <div className="navbar-inner">
            <div className="navbar-left">
              <button type="button" className="brand" onClick={handleReset}>
                <span>KOMA</span>
              </button>

              <nav className="nav-links" aria-label="Main navigation">
                <Link to="/" className={`nav-link ${isHome ? "active" : ""}`}>
                  {t("home")}
                </Link>
                <Link
                  to="/?category=latest"
                  className={`nav-link ${activeCategory === "latest" && !isDiscover ? "active" : ""}`}
                >
                  {t("latest")}
                </Link>
                <Link
                  to="/?category=featured"
                  className={`nav-link ${activeCategory === "featured" && !isDiscover ? "active" : ""}`}
                >
                  {t("featured")}
                </Link>
                <Link
                  to="/?category=ranking"
                  className={`nav-link ${activeCategory === "ranking" && !isDiscover ? "active" : ""}`}
                >
                  {t("ranking")}
                </Link>
                <Link
                  to="/?discover=1"
                  className={`nav-link ${isDiscover ? "active" : ""}`}
                >
                  {t("discover")}
                </Link>
                <Link
                  to="/favorites"
                  className={`nav-link ${isFavorites ? "active" : ""}`}
                >
                  <span>{t("favorites")}</span>
                  {favorites.length > 0 && (
                    <span className="fav-count">{favorites.length}</span>
                  )}
                </Link>
              </nav>
            </div>

            <div className="navbar-right">
              <div className="navbar-tools">
                {searchOpen ? (
                  <form className="nav-search-inline" onSubmit={handleSubmit}>
                    <Search size={15} className="nav-search-icon" />
                    <input
                      ref={searchInputRef}
                      className="nav-search-input"
                      type="text"
                      placeholder={t("searchPlaceholder")}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                    <button
                      type="button"
                      className="nav-search-close"
                      onClick={handleCloseSearch}
                      aria-label="Close search"
                    >
                      <X size={15} />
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

                <Link
                  to="/settings"
                  className={`nav-icon-button ${isSettings ? "active" : ""}`}
                  aria-label={t("settings")}
                  title={t("settings")}
                >
                  <Settings size={18} />
                </Link>
              </div>

              {!user && !authLoading && (
                <div className="navbar-actions">
                  <Link
                    to="/auth?mode=register"
                    className="profile-button nav-user-link"
                  >
                    <User size={16} />
                    <span>{t("signIn")}</span>
                  </Link>
                  <Link
                    to="/auth?mode=login"
                    className="profile-button nav-user-link"
                  >
                    <span>{t("logIn")}</span>
                  </Link>
                </div>
              )}
            </div>
          </div>
        </header>
      )}

      <div className="app-content">
        <Routes>
          <Route path="/" element={<CatalogPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/favorites" element={<FavoritesPage />} />
          <Route
            path="/settings"
            element={<SettingsPage theme={theme} onChangeTheme={setTheme} />}
          />
          <Route path="/manga/:id" element={<MangaDetailPage />} />
          <Route path="/read/:chapterId" element={<ReaderPage />} />
        </Routes>
      </div>

      {!hideChrome && (
        <footer className="site-footer">
          <div className="site-footer-inner">
            <span className="site-footer-brand">
              Koma Manga Reader · v{APP_VERSION}
            </span>
            <div className="site-footer-links">
              <Link to="/settings" className="site-footer-link">
                {t("settings")}
              </Link>
              <a
                href="https://github.com/bpedrazav/koma-manga-reader"
                target="_blank"
                rel="noreferrer"
                className="site-footer-link"
              >
                GitHub
              </a>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}

export default App;
