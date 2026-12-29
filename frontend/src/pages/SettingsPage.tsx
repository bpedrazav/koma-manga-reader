import { ArrowLeft, LogOut, Moon, Sun, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useUiLang } from "../i18n";
import { APP_VERSION } from "../lib/version";

const GITHUB_REPO_URL = "https://github.com/bpedrazav/koma-manga-reader";

interface SettingsPageProps {
  theme: "dark" | "light";
  onChangeTheme: (next: "dark" | "light") => void;
}

export function SettingsPage({
  theme,
  onChangeTheme,
}: SettingsPageProps) {
  const { uiLang, setUiLang, t } = useUiLang();
  const { user, logout, deleteAccount } = useAuth();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);

  function handleSelectUiLang(next: "en" | "es") {
    setUiLang(next);
    try {
      localStorage.setItem("koma:chapter-lang", next);
    } catch {
      // Ignore storage errors
    }
  }

  async function handleDelete() {
    setDeleting(true);
    setAccountError(null);
    try {
      await deleteAccount();
      setConfirmDelete(false);
    } catch (err) {
      setAccountError((err as Error).message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="settings-page">
      <div className="detail-top-bar">
        <Link to="/" className="back-button">
          <ArrowLeft size={15} />
          <span>{t("back")}</span>
        </Link>
      </div>

      <h1 className="settings-page-title">{t("settings")}</h1>

      <div className="settings-grid">
        <section className="settings-card">
          <div className="settings-row">
            <div>
              <h2 className="settings-label">{t("appearance")}</h2>
              <p className="settings-desc">{t("appearanceDesc")}</p>
            </div>
            <div className="lang-tabs" role="group" aria-label={t("appearance")}>
              <button
                type="button"
                className={`lang-tab theme-tab ${theme === "dark" ? "active" : ""}`}
                onClick={() => onChangeTheme("dark")}
              >
                <Moon size={13} />
                <span>{t("dark")}</span>
              </button>
              <button
                type="button"
                className={`lang-tab theme-tab ${theme === "light" ? "active" : ""}`}
                onClick={() => onChangeTheme("light")}
              >
                <Sun size={13} />
                <span>{t("light")}</span>
              </button>
            </div>
          </div>

          <div className="settings-divider" />

          <div className="settings-row">
            <div>
              <h2 className="settings-label">{t("interfaceLanguage")}</h2>
              <p className="settings-desc">{t("interfaceLanguageDesc")}</p>
            </div>
            <div className="lang-tabs" role="group" aria-label={t("interfaceLanguage")}>
              <button
                type="button"
                className={`lang-tab ${uiLang === "en" ? "active" : ""}`}
                onClick={() => handleSelectUiLang("en")}
              >
                English
              </button>
              <button
                type="button"
                className={`lang-tab ${uiLang === "es" ? "active" : ""}`}
                onClick={() => handleSelectUiLang("es")}
              >
                Español
              </button>
            </div>
          </div>
        </section>

        <section className="settings-card">
          <div className="settings-row">
            <div>
              <h2 className="settings-label">{t("account")}</h2>
              <p className="settings-desc">
                {user ? `${user.username} · ${user.email}` : t("notSignedIn")}
              </p>
            </div>

            {!user ? (
              <div className="navbar-actions">
                <Link to="/auth?mode=register" className="profile-button nav-user-link">
                  {t("signIn")}
                </Link>
                <Link to="/auth?mode=login" className="profile-button nav-user-link">
                  {t("logIn")}
                </Link>
              </div>
            ) : (
              <button
                type="button"
                className="profile-button"
                onClick={() => void logout()}
              >
                <LogOut size={15} />
                <span>{t("signOut")}</span>
              </button>
            )}
          </div>

          {user && (
            <>
              <div className="settings-divider" />
              <div className="settings-row">
                <div>
                  <p className="settings-label">{t("deleteAccount")}</p>
                  <p className="settings-desc">{t("deleteConfirm")}</p>
                </div>

                {!confirmDelete ? (
                  <button
                    type="button"
                    className="danger-button"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 size={14} />
                    <span>{t("deleteAccount")}</span>
                  </button>
                ) : (
                  <div className="navbar-actions">
                    <button
                      type="button"
                      className="profile-button"
                      onClick={() => setConfirmDelete(false)}
                      disabled={deleting}
                    >
                      {t("cancel")}
                    </button>
                    <button
                      type="button"
                      className="danger-button solid"
                      onClick={() => void handleDelete()}
                      disabled={deleting}
                    >
                      {deleting ? t("deleting") : t("confirm")}
                    </button>
                  </div>
                )}
              </div>
              {accountError && <p className="feedback error">{accountError}</p>}
            </>
          )}
        </section>

        <section className="settings-card">
          <div className="settings-row">
            <div>
              <h2 className="settings-label">{t("openSource")}</h2>
              <p className="settings-desc">{t("openSourceDesc")}</p>
            </div>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="contribute-link"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12Z" />
              </svg>
              <span>{t("contribute")}</span>
            </a>
          </div>
        </section>

        <footer className="settings-version">Koma Manga Reader · v{APP_VERSION}</footer>
      </div>
    </main>
  );
}
