import { useCallback, useEffect, useState } from "react";

export type UiLang = "en" | "es";

const LANG_KEY = "koma_ui_lang";
const LANG_EVENT = "koma:lang-changed";

const DICTIONARY = {
  en: {
    home: "Home",
    latest: "Latest",
    history: "History",
    historySubtitle: "Pick up where you left off and organize your reads.",
    historyEmpty: "You haven't read any chapters yet.",
    historyEmptyFilter: "No manga in this category yet.",
    historyFilterAll: "All",
    historyFilterStarting: "Starting",
    historyFilterInProgress: "In Progress",
    historyFilterCompleted: "Completed",
    resume: "Resume",
    resumeShort: "Resume",
    markCompleted: "Mark as completed",
    unmarkCompleted: "Mark as in progress",
    removeFromHistory: "Remove from history",
    lastRead: "Last read",
    featured: "Featured",
    ranking: "Ranking",
    discover: "Discover",
    favorites: "Favorites",
    favoritesSubtitle: "Your saved manga for quick access.",
    noFavoritesYet: "You haven't added any favorites yet.",
    browseCatalog: "Browse Catalog",
    removeFromFavorites: "Remove from favorites",
    searchPlaceholder: "Search manga...",
    signIn: "Sign Up",
    logIn: "Log In",
    back: "Back",
    backToHome: "Back to Home",
    viewAll: "View all",
    category: "Category",
    status: "Status",
    genre: "Genre",
    allGenres: "All Genres",
    letter: "Letter",
    clearFilters: "Clear Filters",
    show: "Show",
    prev: "Prev",
    next: "Next",
    popular: "Popular",
    topRated: "Top Rated",
    all: "All",
    noCover: "No Cover",
    similarManga: "Similar Manga",
    chapterList: "Chapter List",
    availableLanguages: "Available Languages",
    seriesInfo: "Series Info",
    release: "Release",
    origin: "Origin",
    share: "Share",
    copyLink: "Copy Link",
    copied: "Copied",
    addToFavorites: "Add to Favorites",
    inFavorites: "In Favorites",
    overview: "Overview",
    showMore: "Show more",
    showLess: "Show less",
    read: "Read",
    external: "External",
    newest: "Newest",
    oldest: "Oldest",
    loadingManga: "Loading manga...",
    noChaptersAvailable:
      "No chapters available in this language. Try switching to another language in the sidebar.",
    oneshot: "Oneshot",
    chapterShort: "Ch.",
    chapterWord: "Chapter",
    dataSaver: "Data Saver",
    original: "Original",
    scrollMode: "Scroll",
    pageMode: "Page",
    prevChapter: "Prev Ch.",
    nextChapter: "Next Ch.",
    pagesWord: "pages",
    loadingPages: "Loading chapter pages...",
    noPagesAvailable: "No pages available for this chapter.",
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
    cancel: "Cancel",
    confirm: "Confirm",
    deleting: "Deleting...",
    notSignedIn: "You are not logged in.",
    openSource: "Open Source",
    openSourceDesc: "View source code or contribute on GitHub",
    contribute: "Contribute on GitHub",
  },
  es: {
    home: "Inicio",
    latest: "Reciente",
    history: "Historial",
    historySubtitle: "Retoma donde lo dejaste y organiza tus lecturas.",
    historyEmpty: "Aún no has leído ningún capítulo.",
    historyEmptyFilter: "No hay mangas en esta categoría todavía.",
    historyFilterAll: "Todos",
    historyFilterStarting: "Empezando",
    historyFilterInProgress: "En progreso",
    historyFilterCompleted: "Terminados",
    resume: "Continuar leyendo",
    resumeShort: "Continuar",
    markCompleted: "Marcar como terminado",
    unmarkCompleted: "Marcar en progreso",
    removeFromHistory: "Quitar del historial",
    lastRead: "Último leído",
    featured: "Destacados",
    ranking: "Ranking",
    discover: "Descubrir",
    favorites: "Favoritos",
    favoritesSubtitle: "Tus mangas guardados para acceso rápido.",
    noFavoritesYet: "Aún no has añadido ningún favorito.",
    browseCatalog: "Explorar catálogo",
    removeFromFavorites: "Quitar de favoritos",
    searchPlaceholder: "Buscar manga...",
    signIn: "Registrarse",
    logIn: "Iniciar sesión",
    back: "Volver",
    backToHome: "Volver al inicio",
    viewAll: "Ver todo",
    category: "Categoría",
    status: "Estado",
    genre: "Género",
    allGenres: "Todos los géneros",
    letter: "Letra",
    clearFilters: "Limpiar filtros",
    show: "Mostrar",
    prev: "Anterior",
    next: "Siguiente",
    popular: "Populares",
    topRated: "Mejor valorados",
    all: "Todos",
    noCover: "Sin portada",
    similarManga: "Mangas Similares",
    chapterList: "Lista de Capítulos",
    availableLanguages: "Idiomas Disponibles",
    seriesInfo: "Información de la serie",
    release: "Estreno",
    origin: "Origen",
    share: "Compartir",
    copyLink: "Copiar enlace",
    copied: "Copiado",
    addToFavorites: "Añadir a Favoritos",
    inFavorites: "En Favoritos",
    overview: "Sinopsis",
    showMore: "Ver más",
    showLess: "Ver menos",
    read: "Leer",
    external: "Externo",
    newest: "Más recientes",
    oldest: "Más antiguos",
    loadingManga: "Cargando manga...",
    noChaptersAvailable:
      "No hay capítulos disponibles en este idioma. Prueba cambiando a otro idioma en el panel lateral.",
    oneshot: "One-shot",
    chapterShort: "Cap.",
    chapterWord: "Capítulo",
    dataSaver: "Ahorro",
    original: "Original",
    scrollMode: "Cascada",
    pageMode: "Página",
    prevChapter: "Cap. ant.",
    nextChapter: "Sig. cap.",
    pagesWord: "páginas",
    loadingPages: "Cargando páginas del capítulo...",
    noPagesAvailable: "No hay páginas disponibles para este capítulo.",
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
    cancel: "Cancelar",
    confirm: "Confirmar",
    deleting: "Eliminando...",
    notSignedIn: "No has iniciado sesión.",
    openSource: "Código Abierto",
    openSourceDesc: "Mira el código o colabora en GitHub",
    contribute: "Contribuir en GitHub",
  },
} as const;

export type TranslationKey = keyof typeof DICTIONARY.en;

const SHELF_TITLES_ES: Record<string, string> = {
  popular: "Populares ahora",
  hits: "Mejor valorados",
  shonen: "Acción y Shōnen",
  psychological: "Psicológico y Suspenso",
  scifi: "Ciencia Ficción",
  sports: "Deportes",
  adventure: "Aventura",
  horror: "Terror y Oscuro",
  mystery: "Misterio",
  historical: "Histórico",
  romance: "Romance",
  fantasy: "Fantasía",
  comedy: "Comedia",
  completed: "Series terminadas",
  ongoing: "Éxitos en emisión",
};

const STATUS_LABELS_ES: Record<string, string> = {
  ongoing: "En emisión",
  completed: "Terminado",
  hiatus: "En pausa",
  cancelled: "Cancelado",
  unknown: "Desconocido",
};

const STATUS_LABELS_EN: Record<string, string> = {
  ongoing: "Ongoing",
  completed: "Completed",
  hiatus: "Hiatus",
  cancelled: "Cancelled",
  unknown: "Unknown",
};

const ORIGIN_LABELS_ES: Record<string, string> = {
  ja: "Japón (JA)",
  ko: "Corea (KO)",
  zh: "China (ZH)",
  "zh-hk": "Hong Kong (ZH)",
  en: "Inglés (EN)",
  es: "Español (ES)",
  fr: "Francia (FR)",
};

const TAG_LABELS_ES: Record<string, string> = {
  action: "Acción",
  adaptation: "Adaptación",
  adventure: "Aventura",
  aliens: "Alienígenas",
  animals: "Animales",
  anthology: "Antología",
  "award winning": "Premiado",
  "boys' love": "Boys' Love",
  comedy: "Comedia",
  cooking: "Cocina",
  crime: "Crimen",
  crossdressing: "Crossdressing",
  delinquents: "Delincuentes",
  demons: "Demonios",
  doujinshi: "Doujinshi",
  drama: "Drama",
  fantasy: "Fantasía",
  "full color": "A todo color",
  "fan colored": "Coloreado por fans",
  genderswap: "Cambio de género",
  ghosts: "Fantasmas",
  "girls' love": "Girls' Love",
  gore: "Gore",
  gyaru: "Gyaru",
  harem: "Harem",
  historical: "Histórico",
  horror: "Terror",
  incest: "Incesto",
  isekai: "Isekai",
  loli: "Loli",
  "long strip": "Formato vertical",
  mafia: "Mafia",
  magic: "Magia",
  "magical girls": "Chicas mágicas",
  "martial arts": "Artes marciales",
  mecha: "Mecha",
  medical: "Médico",
  military: "Militar",
  monster: "Monstruo",
  monsters: "Monstruos",
  "monster girls": "Chicas monstruo",
  music: "Música",
  mystery: "Misterio",
  ninja: "Ninjas",
  ninjas: "Ninjas",
  "office workers": "Vida de oficina",
  "official colored": "Color oficial",
  "one-shot": "One-shot",
  oneshot: "One-shot",
  philosophical: "Filosófico",
  police: "Policía",
  "post-apocalyptic": "Postapocalíptico",
  psychological: "Psicológico",
  reincarnation: "Reencarnación",
  "reverse harem": "Harem inverso",
  romance: "Romance",
  samurai: "Samurái",
  "school life": "Vida escolar",
  "sci-fi": "Ciencia ficción",
  "self-published": "Autopublicado",
  "sexual violence": "Violencia sexual",
  shota: "Shota",
  "slice of life": "Recuentos de la vida",
  sports: "Deportes",
  superhero: "Superhéroes",
  superheroes: "Superhéroes",
  supernatural: "Sobrenatural",
  survival: "Supervivencia",
  thriller: "Suspenso",
  "time travel": "Viajes en el tiempo",
  "traditional games": "Juegos tradicionales",
  tragedy: "Tragedia",
  "user created": "Creado por usuarios",
  vampires: "Vampiros",
  "video games": "Videojuegos",
  villainess: "Villana",
  "virtual reality": "Realidad virtual",
  "web comic": "Webcómic",
  wuxia: "Wuxia",
  zombies: "Zombis",
  "4-koma": "4-Koma",
  shounen: "Shōnen",
  seinen: "Seinen",
  shoujo: "Shōjo",
  josei: "Josei",
};

export function translateShelfTitle(
  shelfId: string,
  fallback: string,
  uiLang: UiLang
): string {
  if (uiLang === "es") {
    return SHELF_TITLES_ES[shelfId] ?? fallback;
  }
  return fallback;
}

export function translateStatus(status: string, uiLang: UiLang): string {
  const key = status.trim().toLowerCase();
  if (uiLang === "es") return STATUS_LABELS_ES[key] ?? status;
  return STATUS_LABELS_EN[key] ?? status;
}

export function translateOriginLanguage(code: string, uiLang: UiLang): string {
  const key = code.trim().toLowerCase();
  if (uiLang === "es" && ORIGIN_LABELS_ES[key]) {
    return ORIGIN_LABELS_ES[key];
  }
  return code.toUpperCase();
}

export function translateTag(tag: string, uiLang: UiLang): string {
  if (uiLang !== "es") return tag;
  return TAG_LABELS_ES[tag.trim().toLowerCase()] ?? tag;
}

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
