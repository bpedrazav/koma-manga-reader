import { useCallback, useEffect, useState } from "react";

export type UiLang = "en" | "es";

const LANG_KEY = "koma_ui_lang";
const LANG_EVENT = "koma:lang-changed";

const DICTIONARY = {
  en: {
    home: "Home",
    latest: "Latest",
    featured: "Featured",
    ranking: "Ranking",
    discover: "Discover",
    favorites: "Favorites",
    searchPlaceholder: "Search manga...",
    signIn: "Sign Up",
    logIn: "Log In",
    back: "Back",
    backToHome: "Back to Home",
    similarManga: "Similar Manga",
    chapterList: "Chapter List",
    availableLanguages: "Available Languages",
    seriesInfo: "Series Info",
    share: "Share",
    copyLink: "Copy Link",
    copied: "Copied",
    addToFavorites: "Add to Favorites",
    inFavorites: "In Favorites",
    overview: "Overview",
    showMore: "Show more",
    showLess: "Show less",
    settings: "Settings",
    appearance: "Appearance",
    appearanceDesc: "Choose dark or warm paper mode",
    dark: "Dark",
    light: "Light",
    interfaceLanguage: "Language",
    interfaceLanguageDesc: "Change app interface language",
    account: "Account",
    accountDesc: "Manage your Koma session",
    signOut: "Log Out",
    deleteAccount: "Delete Account",
    deleteConfirm: "Are you sure? This permanently deletes your account.",
    notSignedIn: "You are not logged in.",
    openSource: "Open Source",
    openSourceDesc: "View source code or contribute on GitHub",
    contribute: "Contribute on GitHub",
  },
  es: {
    home: "Inicio",
    latest: "Reciente",
    featured: "Destacados",
    ranking: "Ranking",
    discover: "Descubrir",
    favorites: "Favoritos",
    searchPlaceholder: "Buscar manga...",
    signIn: "Registrarse",
    logIn: "Iniciar sesión",
    back: "Volver",
    backToHome: "Volver al inicio",
    similarManga: "Mangas Similares",
    chapterList: "Lista de Capítulos",
    availableLanguages: "Idiomas Disponibles",
    seriesInfo: "Información",
    share: "Compartir",
    copyLink: "Copiar enlace",
    copied: "Copiado",
    addToFavorites: "Añadir a Favoritos",
    inFavorites: "En Favoritos",
    overview: "Sinopsis",
    showMore: "Ver más",
    showLess: "Ver menos",
    settings: "Configuración",
    appearance: "Apariencia",
    appearanceDesc: "Elige modo oscuro o modo claro",
    dark: "Oscuro",
    light: "Claro",
    interfaceLanguage: "Idioma",
    interfaceLanguageDesc: "Cambia el idioma de la interfaz",
    account: "Cuenta",
    accountDesc: "Administra tu sesión en Koma",
    signOut: "Cerrar sesión",
    deleteAccount: "Eliminar cuenta",
    deleteConfirm: "¿Estás seguro? Esto eliminará tu cuenta permanentemente.",
    notSignedIn: "No has iniciado sesión.",
    openSource: "Código Abierto",
    openSourceDesc: "Mira el código o colabora en GitHub",
    contribute: "Contribuir en GitHub",
  },
} as const;

export type TranslationKey = keyof typeof DICTIONARY.en;

export function useUiLang() {
  const [lang, setLangState] = useState<UiLang>(() =>
    localStorage.getItem(LANG_KEY) === "es" ? "es" : "en"
  );

  useEffect(() => {
    const sync = () => {
      setLangState(localStorage.getItem(LANG_KEY) === "es" ? "es" : "en");
    };
    window.addEventListener(LANG_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(LANG_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const setUiLang = useCallback((next: UiLang) => {
    localStorage.setItem(LANG_KEY, next);
    setLangState(next);
    window.dispatchEvent(new Event(LANG_EVENT));
  }, []);

  const t = useCallback(
    (key: TranslationKey) => DICTIONARY[lang][key],
    [lang]
  );

  return { uiLang: lang, setUiLang, t };
}
