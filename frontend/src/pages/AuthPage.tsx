import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useUiLang } from "../i18n";
import { apiFetch, apiUrl, setStoredToken } from "../lib/api";

export function AuthPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, refresh, login, register } = useAuth();
  const { uiLang, t } = useUiLang();

  const initialMode =
    searchParams.get("mode") === "register" ? "register" : "login";
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [providers, setProviders] = useState({ google: false, github: false });
  const [bgCoverUrl, setBgCoverUrl] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const featuredIds = [
      "a1c7c817-4e59-43b7-9365-09675a149a6f", // One Piece
      "c52b2ce3-7f95-469c-96b0-479524fb7a1a", // Jujutsu Kaisen
      "d8a959f7-648e-4c8d-8f23-f1f3f8e129f3", // One Punch-Man
    ];
    const picked = featuredIds[Math.floor(Math.random() * featuredIds.length)];

    apiFetch(`/api/manga/${picked}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { data?: { coverUrl?: string | null } } | null) => {
        const url = json?.data?.coverUrl;
        if (url) setBgCoverUrl(apiUrl(url));
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const paramMode = searchParams.get("mode");
    const oauthError = searchParams.get("oauth_error");
    if ((paramMode === "register" || paramMode === "login") && !oauthError) {
      setMode(paramMode);
    }
  }, [searchParams]);

  useEffect(() => {
    const token = searchParams.get("token");
    const oauthError = searchParams.get("oauth_error");

    if (token) {
      let cancelled = false;
      setStoredToken(token);
      void refresh().then((authedUser) => {
        if (cancelled) return;
        if (authedUser) {
          navigate("/", { replace: true });
        } else {
          setError(
            uiLang === "es"
              ? "No se pudo verificar tu sesión. Inténtalo de nuevo."
              : "Could not verify your session. Please try again."
          );
          setSearchParams({ mode }, { replace: true });
        }
      });
      return () => {
        cancelled = true;
      };
    }

    if (oauthError) {
      if (oauthError === "google_not_configured") {
        setError(
          uiLang === "es"
            ? "Google OAuth no está configurado todavía en el servidor (.env)."
            : "Google OAuth is not configured on the server (.env) yet."
        );
      } else if (oauthError === "github_not_configured") {
        setError(
          uiLang === "es"
            ? "GitHub OAuth no está configurado todavía en el servidor (.env)."
            : "GitHub OAuth is not configured on the server (.env) yet."
        );
      } else {
        setError(
          uiLang === "es"
            ? "No se pudo iniciar sesión. Inténtalo de nuevo."
            : "Could not complete sign in. Please try again."
        );
      }
      setSearchParams({ mode }, { replace: true });
    }
  }, [searchParams, refresh, navigate, setSearchParams, mode, uiLang]);

  useEffect(() => {
    if (user) {
      navigate("/", { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch("/api/auth/providers", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { google?: boolean; github?: boolean } | null) => {
        if (json) {
          setProviders({
            google: Boolean(json.google),
            github: Boolean(json.github),
          });
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === "register") {
        await register(username, email, password);
      } else {
        await login(email, password);
      }
      navigate("/", { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  function switchMode(next: "login" | "register") {
    setMode(next);
    setError(null);
    setPassword("");
    setSearchParams({ mode: next }, { replace: true });
  }

  return (
    <main className="auth-page">
      {bgCoverUrl && (
        <div
          className="auth-backdrop"
          style={{ backgroundImage: `url(${bgCoverUrl})` }}
          aria-hidden="true"
        />
      )}

      <div className="auth-shell">
        <div className="auth-shell-top">
          <Link to="/" className="back-button">
            <ArrowLeft size={15} />
            <span>{t("back")}</span>
          </Link>
        </div>

        <div className="auth-brand-header">
          <h1 className="auth-brand">KOMA</h1>
        </div>

        <form className="auth-card" onSubmit={handleSubmit}>
          <h2 className="auth-form-title">
            {mode === "register" ? t("signIn") : t("logIn")}
          </h2>

          {mode === "register" && (
            <input
              className="auth-input"
              type="text"
              placeholder={uiLang === "es" ? "Nombre de usuario" : "Username"}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              minLength={2}
              autoComplete="nickname"
            />
          )}

          <input
            className="auth-input"
            type="email"
            placeholder={uiLang === "es" ? "Correo electrónico" : "Email address"}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />

          <div className="password-wrap">
            <input
              className="auth-input password-input"
              type={showPassword ? "text" : "password"}
              placeholder={
                mode === "register"
                  ? uiLang === "es"
                    ? "Contraseña (mín. 6 caracteres)"
                    : "Password (min. 6 characters)"
                  : uiLang === "es"
                    ? "Contraseña"
                    : "Password"
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShowPassword((prev) => !prev)}
            >
              {showPassword
                ? uiLang === "es"
                  ? "OCULTAR"
                  : "HIDE"
                : uiLang === "es"
                  ? "VER"
                  : "SHOW"}
            </button>
          </div>

          {error && (
            <p role="alert" className="auth-error">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="auth-submit-btn"
            disabled={submitting}
          >
            {submitting
              ? uiLang === "es"
                ? "Cargando..."
                : "Please wait..."
              : mode === "register"
                ? t("signIn")
                : t("logIn")}
          </button>

          <div className="auth-divider">
            <span />
            <span>{uiLang === "es" ? "O" : "OR"}</span>
            <span />
          </div>

          <div className="oauth-list">
            <a
              href={apiUrl("/api/auth/google/start")}
              className="oauth-btn"
              title={
                providers.google
                  ? undefined
                  : "Configure GOOGLE_CLIENT_ID in backend .env"
              }
            >
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              <span>
                {uiLang === "es"
                  ? "Continuar con Google"
                  : "Continue with Google"}
              </span>
            </a>

            <a
              href={apiUrl("/api/auth/github/start")}
              className="oauth-btn"
              title={
                providers.github
                  ? undefined
                  : "Configure GITHUB_CLIENT_ID in backend .env"
              }
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12Z" />
              </svg>
              <span>
                {uiLang === "es"
                  ? "Continuar con GitHub"
                  : "Continue with GitHub"}
              </span>
            </a>
          </div>

          <button
            type="button"
            className="auth-switch-btn"
            onClick={() => switchMode(mode === "login" ? "register" : "login")}
          >
            {mode === "login"
              ? uiLang === "es"
                ? "Crear una cuenta nueva"
                : "Create a new account"
              : uiLang === "es"
                ? "Ya tengo cuenta · Iniciar sesión"
                : "Already have an account · Log In"}
          </button>
        </form>
      </div>
    </main>
  );
}
