# System Diagrams & Architecture — Koma Manga Reader (v1.2.0)

Visual and technical documentation of the **Koma** ecosystem, covering the Progressive Web App (PWA) frontend, the primary backend orchestrator (`koma-backend`), MongoDB Atlas persistence, and the decoupled Spanish scraping microservice (`koma-es-scraper`).

## Table of Contents

1. [System Architecture Overview](#1-system-architecture-overview)
2. [Database & Client Persistence](#2-database--client-persistence)
3. [User Journey & Navigation Flow](#3-user-journey--navigation-flow)
4. [Critical Process Flows](#4-critical-process-flows)
   - [4.1 Multi-Provider Chapter Merge](#41-multi-provider-chapter-merge)
   - [4.2 OAuth 2.0 Authentication & Cross-Device Sync](#42-oauth-20-authentication--cross-device-sync)
5. [Class & Module Diagram](#5-class--module-diagram)
6. [Reading History State Machine](#6-reading-history-state-machine)

---

## 1. System Architecture Overview

High-level view of every service, external API, image proxy, and persistence layer in Koma. Spanish scraping lives in a separate microservice repository (`koma-es-scraper`) to isolate upstream fragility, simplify maintenance, and deploy independently.

```mermaid
flowchart TD
    subgraph Client ["Client (GitHub Pages — PWA)"]
        Browser["iOS / Desktop Browser (React 19 + TS + Vite 8)"]
        LS["localStorage (Local Cache & Session)"]
        Browser <--> LS
    end

    subgraph Backend ["Primary Backend (Render — koma-backend)"]
        Sec["Security Middleware (Rate Limiters & HTTP Headers)"]
        Auth["Auth & Sync (JWT + scrypt + OAuth 2.0)"]
        Catalog["Catalog Engine & Chapter Merger"]
        ImgProxy["Cover & Image Proxy (SSRF Allowlist)"]
        Sec --> Auth
        Sec --> Catalog
        Sec --> ImgProxy
    end

    subgraph Data ["Persistence & Identity"]
        Mongo["MongoDB Atlas (DB koma, collection users)"]
        JsonFb["Local data/users.json (Dev fallback only)"]
        GoogleOAuth["Google OAuth 2.0"]
        GitHubOAuth["GitHub OAuth"]
    end

    subgraph ExternalAPIs ["Direct APIs & Backup Providers"]
        MangaDex["MangaDex API (Catalog, covers, chapters, at-home)"]
        AniList["AniList GraphQL (Ranking, recommendations, catalog fallback)"]
        Translate["Google Translate (Cached ES synopses)"]
        WeebCentral["WeebCentral (EN backup)"]
        MangaPill["MangaPill (EN backup)"]
    end

    subgraph Microservice ["Decoupled Microservice (Repo koma-es-scraper)"]
        ScraperAPI["Express API / Cloudflare Worker (/chapters, /pages, /image)"]
        Comick["Comick.art (es-419 & es)"]
        ManhwaWeb["ManhwaWeb (ES)"]
        AnzManga["AnzManga25 (ES)"]
        Olympus["Olympus (ES fallback)"]
        ScraperAPI --> Comick
        ScraperAPI --> ManhwaWeb
        ScraperAPI --> AnzManga
        ScraperAPI -. "When all 3 return empty" .-> Olympus
    end

    Browser -- "HTTPS REST + Bearer / Cookie" --> Sec
    Auth <--> Mongo
    Auth -. "Without MONGODB_URI" .-> JsonFb
    Auth <--> GoogleOAuth
    Auth <--> GitHubOAuth
    Catalog <--> MangaDex
    Catalog <--> AniList
    Catalog <--> Translate
    Catalog <--> WeebCentral
    Catalog <--> MangaPill
    Catalog -- "SPANISH_PROVIDER_URL" --> ScraperAPI
    ImgProxy --> MangaDex
    ImgProxy --> WeebCentral
    ImgProxy --> MangaPill
    Browser -- "Direct /image proxy (max 15 MB, image/*)" --> ScraperAPI
```

---

## 2. Database & Client Persistence

In **MongoDB Atlas**, database `koma` stores each account as a single document in the `users` collection, with sanitized `favorites` and `readingHistory` arrays embedded inside the user document so concurrent updates cannot overwrite other accounts. The browser complements this with `localStorage` keys for instant startup and cross-device sync control.

```mermaid
erDiagram
    USER ||--o{ FAVORITE_MANGA : "embeds favorites (max 300)"
    USER ||--o{ READING_HISTORY_ENTRY : "embeds readingHistory (max 200)"
    USER ||--|| CLIENT_LOCAL_STORAGE : "syncs with browser cache"

    USER {
        string id PK "UUID v4"
        string username "2 to 40 chars"
        string email UK "Normalized lowercase"
        string passwordHash "scrypt salt:derived (empty for OAuth)"
        string provider "local, google or github"
        string createdAt "ISO-8601 timestamp"
    }

    FAVORITE_MANGA {
        string id PK "Manga ID (max 100 chars)"
        string title "Max 200 chars"
        string description "Max 2000 chars"
        string status "ongoing, completed or hiatus"
        int year "Nullable"
        string originalLanguage "Origin language code (optional)"
        string coverUrl "Proxy path or null (max 500 chars)"
        string tags "Array up to 15 tags"
    }

    READING_HISTORY_ENTRY {
        string mangaId PK "Manga ID (max 100 chars)"
        string title "Max 200 chars"
        string coverUrl "Proxy path or null (max 500 chars)"
        string mangaStatus "ongoing, completed, hiatus or unknown"
        string lastChapterId "Chapter ID (max 300 chars)"
        string lastChapterNumber "Number or null (max 40 chars)"
        string lastChapterTitle "Title or null (max 200 chars)"
        string lastLang "en, es or all (max 20 chars)"
        string readChapters "Unique chapter keys (max 500)"
        int totalChapters "Integer 0 to 100000"
        boolean completed "Auto-detected or manual toggle"
        string updatedAt "ISO-8601 (sorted descending)"
    }

    CLIENT_LOCAL_STORAGE {
        string koma_auth_token "JWT Bearer session token"
        string koma_auth_user "Cached user profile JSON"
        string koma_favorites "Local favorites array"
        string koma_favorites_owner "Owner user ID for sync guard"
        string koma_reading_history "Local reading history array"
        string koma_history_owner "Owner user ID for history sync"
        string koma_ui_lang "en or es"
        string koma_theme "dark or light"
        string koma_chapter_lang "en, es or all"
    }
```

---

## 3. User Journey & Navigation Flow

Complete user journey across the PWA routes (`HashRouter`), covering discovery, history management, manga details, reading, and settings.

```mermaid
flowchart TD
    Start(["Entry Point (Home /)"]) --> Shelves["Curated Shelves (Popular, Top Rated, Action, Romance, Fantasy, Comedy, Completed, Ongoing)"]
    Start --> Search["Inline Search (/?q=...)"]
    Start --> Nav{"Top Navigation"}

    Nav --> Discover["Discover (/?discover=1: category, status, genre, A-Z letter, pagination)"]
    Nav --> Featured["Featured (/?category=featured)"]
    Nav --> Ranking["Ranking (/?category=ranking via AniList + MangaDex)"]
    Nav --> Favorites["Favorites (/favorites)"]
    Nav --> History["History (/history)"]
    Nav --> Settings["Settings (/settings)"]
    Nav --> Auth["Authentication (/auth: Local, Google, GitHub)"]

    History --> HistTabs["Filters: All, Starting, In Progress, Completed"]
    HistTabs --> HistActions["Toggle completed or remove entry"]
    HistTabs --> ResumeDirect["Resume button (opens reader directly)"]

    Settings --> ThemeToggle["Theme (Dark / Light warm paper)"]
    Settings --> LangToggle["Interface language (EN / ES)"]
    Settings --> AccountMgmt["Log out or delete account"]
    Settings --> GitHubLink["Contribute on GitHub + Version v1.2.0"]

    Auth --> Start

    Shelves --> Detail["Manga Detail (/manga/:id)"]
    Search --> Detail
    Discover --> Detail
    Featured --> Detail
    Ranking --> Detail
    Favorites --> Detail
    HistTabs --> Detail

    Detail --> FavToggle["Add or remove Favorite"]
    Detail --> LangSwitch["Switch chapter language (EN / ES / All)"]
    Detail --> Similar["Similar Manga (AniList)"]
    Similar --> Detail
    Detail --> HeroCTA{"Existing reading progress?"}
    HeroCTA -- "No" --> ReadFirst["Read #001"]
    HeroCTA -- "Yes" --> ResumeCTA["Resume #XXX"]

    ReadFirst --> Reader["Immersive Reader (/read/:chapterId)"]
    ResumeCTA --> Reader
    ResumeDirect --> Reader
    Detail -- "Click chapter row" --> Reader

    Reader --> ModeSwitch["Scroll / Page mode + Data Saver / Original"]
    Reader --> RetryImg["Auto-retry & fallback images with Retry button"]
    Reader --> NavChapter["Previous / Next chapter"]
    Reader --> SaveProgress["Auto-record progress (local + MongoDB)"]
    SaveProgress --> Detail
```

---

## 4. Critical Process Flows

### 4.1 Multi-Provider Chapter Merge

`GET /api/manga/:id/chapters` orchestrates MangaDex, the decoupled `koma-es-scraper` microservice, and English backup providers to fill missing gaps while prioritizing readable in-app chapters over external redirects.

```mermaid
flowchart TD
    Req["GET /api/manga/:id/chapters (lang, order)"] --> MD["Query MangaDex /feed (strict language first)"]
    MD --> CheckEmpty{"Empty & lang != all?"}
    CheckEmpty -- "Yes" --> MDFB["Retry MangaDex with language fallback"]
    CheckEmpty -- "No" --> Resolve["Resolve primary & alternate titles"]
    MDFB --> Resolve

    Resolve --> WantES{"SPANISH_PROVIDER_URL set & lang in es/all?"}
    WantES -- "Yes" --> ScraperCall["Call koma-es-scraper /chapters"]
    WantES -- "No" --> SkipES["Skip Spanish scraper"]

    subgraph ScraperParallel ["Inside koma-es-scraper"]
        ScraperCall --> Parallel["Promise.allSettled"]
        Parallel --> CK["Comick.art (es-419 & es)"]
        Parallel --> MW["ManhwaWeb"]
        Parallel --> AZ["AnzManga25"]
        CK --> MergeES["Deduplicate by chapter number"]
        MW --> MergeES
        AZ --> MergeES
        MergeES --> EmptyES{"Merged map empty?"}
        EmptyES -- "Yes" --> OL["Fallback to Olympus"]
        EmptyES -- "No" --> ReturnES["Return sorted ES list"]
        OL --> ReturnES
    end

    ReturnES --> HasES{"lang=es & readable ES chapters found?"}
    SkipES --> HasES
    HasES -- "Yes" --> MergeAll["mergeChapters (prefers readable in-app over externalUrl)"]
    HasES -- "No" --> ENBackups["Query WeebCentral & MangaPill by candidate titles"]
    ENBackups --> MergeAll

    MergeAll --> LangMeta["Compute actual activeLanguage & fallbackFrom"]
    LangMeta --> Resp["Respond sorted JSON (asc or desc)"]
```

### 4.2 OAuth 2.0 Authentication & Cross-Device Sync

End-to-end authentication flow for Google and GitHub OAuth 2.0, including the single-owner merge guard that keeps local guest progress on first sign-in while making MongoDB authoritative on subsequent syncs.

```mermaid
sequenceDiagram
    actor U as User
    participant FE as Frontend PWA (useAuth + Hooks)
    participant BE as Backend (koma-backend)
    participant OA as Google / GitHub OAuth
    participant DB as MongoDB Atlas (koma.users)

    U->>FE: Click Continue with Google / GitHub
    FE->>BE: Redirect to /api/auth/{provider}/start
    BE->>OA: Redirect to consent screen
    OA-->>BE: Callback with ?code=...
    BE->>OA: Exchange code for access_token & profile
    BE->>DB: findUserByEmail / insertUser (if new)
    DB-->>BE: StoredUser document
    BE->>BE: Sign JWT (30d TTL) & set HttpOnly cookie
    BE-->>FE: Redirect to /#/auth?token=JWT
    FE->>FE: Persist Bearer token in localStorage
    FE->>BE: GET /api/auth/me (Authorization Bearer JWT)
    BE->>DB: findUserById(decoded.sub)
    DB-->>BE: User + favorites + readingHistory
    BE-->>FE: 200 OK { user }

    alt First login on this device (different owner)
        FE->>FE: Merge local & remote (favorites + history)
        FE->>BE: PUT /api/auth/favorites & PUT /api/auth/history
        BE->>DB: updateOne with sanitized arrays
        DB-->>BE: OK
    else Already bound to this account (matching owner)
        FE->>FE: Server is authoritative (refresh localStorage)
    end
```

---

## 5. Class & Module Diagram

Structural overview of frontend domain models and hooks, primary backend controllers and providers, and the decoupled Spanish scraper microservice modules.

```mermaid
classDiagram
    class MangaSummary {
        +string id
        +string title
        +string description
        +string status
        +number year
        +string coverUrl
        +string tags
    }

    class MangaDetail {
        +string author
        +string artist
        +string originalLanguage
    }

    class ChapterSummary {
        +string id
        +string chapter
        +string volume
        +string title
        +string language
        +number pages
        +string publishedAt
        +string scanlationGroup
        +string externalUrl
        +string thumbnailUrl
    }

    class ChapterPagesResult {
        +string chapterId
        +string mangaId
        +string mangaTitle
        +string chapter
        +string title
        +string language
        +number pageCount
        +ChapterPageItem pages
    }

    class ReadingHistoryEntry {
        +string mangaId
        +string title
        +string coverUrl
        +string mangaStatus
        +string lastChapterId
        +string lastChapterNumber
        +string lastChapterTitle
        +string lastLang
        +string readChapters
        +number totalChapters
        +boolean completed
        +string updatedAt
    }

    class AuthStore {
        +AuthUser user
        +boolean ready
        +refreshAuth()
        +login(email, password)
        +register(username, email, password)
        +logout()
        +deleteAccount()
        +updateCachedFavorites(favorites)
        +updateCachedHistory(history)
    }

    class FavoritesSyncHook {
        +MangaSummary favorites
        +isFavorite(id)
        +toggleFavorite(manga)
    }

    class ReadingHistoryHook {
        +ReadingHistoryEntry history
        +classifyReadingStatus(entry)
        +getProgress(mangaId)
        +recordRead(payload)
        +toggleCompleted(mangaId)
        +removeFromHistory(mangaId)
    }

    class I18nService {
        +string uiLang
        +setUiLang(lang)
        +t(key)
        +translateShelfTitle(id, fallback, lang)
        +translateStatus(status, lang)
        +translateOriginLanguage(code, lang)
        +translateTag(tag, lang)
    }

    class AuthController {
        +handleAuthProviders()
        +handleGoogleStart()
        +handleGoogleCallback()
        +handleGitHubStart()
        +handleGitHubCallback()
        +handleRegister()
        +handleLogin()
        +handleLogout()
        +handleMe()
        +handleUpdateFavorites()
        +handleUpdateHistory()
        +handleDeleteAccount()
        -sanitizeFavorites(raw)
        -sanitizeReadingHistory(raw)
    }

    class SecurityMiddleware {
        +securityHeaders()
        +createRateLimiter(options)
        +isAllowedImageHost(hostname)
    }

    class MangaDexService {
        +fetchGenreTags()
        +fetchHomeShelves()
        +fetchMangaList(options)
        +fetchMangaDetail(id, lang)
        +fetchMangaChapters(id, lang, order)
        +fetchChapterPages(chapterId)
        +fetchChapterPageImage(id, quality, index)
        +fetchCoverImage(mangaId, fileName, size)
        +fetchMangaRecommendations(mangaId)
    }

    class AniListFallbackService {
        +fetchAniListMangaFallback(query, page, limit)
    }

    class ExternalEsClient {
        +hasExternalSpanishProvider()
        +fetchExternalSpanishChapters(title, order, thumb)
        +fetchExternalSpanishPages(encodedId)
    }

    class WeebCentralProvider {
        +fetchWeebCentralChapters(title, order, thumb)
        +fetchWeebCentralPages(id)
    }

    class MangaPillProvider {
        +fetchMangaPillChapters(title, order, thumb)
        +fetchMangaPillPages(id)
    }

    class SpanishScraperServer {
        +fetchAllSpanishChapters(title, order)
        +fetchSpanishPagesById(id)
        +isAllowedScraperImageHost(hostname)
        +getRefererForImageHost(hostname)
    }

    class ComickSource {
        +fetchComickChapters(title, order)
        +fetchComickPages(id)
    }

    class ManhwaWebSource {
        +fetchManhwaWebChapters(title, order)
        +fetchManhwaWebPages(id)
    }

    class AnzMangaSource {
        +fetchAnzMangaChapters(title, order)
        +fetchAnzMangaPages(id)
    }

    class OlympusSource {
        +fetchOlympusChapters(title, order)
        +fetchOlympusPages(id)
    }

    MangaSummary <|-- MangaDetail
    FavoritesSyncHook --> AuthStore
    FavoritesSyncHook o-- MangaSummary
    ReadingHistoryHook --> AuthStore
    ReadingHistoryHook o-- ReadingHistoryEntry
    AuthStore --> AuthController
    FavoritesSyncHook --> AuthController
    ReadingHistoryHook --> AuthController
    SecurityMiddleware ..> AuthController
    SecurityMiddleware ..> MangaDexService
    MangaDexService ..> AniListFallbackService
    MangaDexService o-- MangaDetail
    MangaDexService o-- ChapterSummary
    MangaDexService o-- ChapterPagesResult
    ExternalEsClient --> SpanishScraperServer
    WeebCentralProvider ..> ChapterSummary
    MangaPillProvider ..> ChapterSummary
    SpanishScraperServer --> ComickSource
    SpanishScraperServer --> ManhwaWebSource
    SpanishScraperServer --> AnzMangaSource
    SpanishScraperServer --> OlympusSource
```

---

## 6. Reading History State Machine

Automatic classification rules enforced by `classifyReadingStatus()`, driven by chapter loads in `ReaderPage` and manual status toggles in `HistoryPage`.

```mermaid
stateDiagram-v2
    [*] --> Unread

    Unread --> Starting: Opens chapter (1 to 2 read and chapter 1 to 3)
    Unread --> InProgress: Opens chapter after chapter 3 (unfinished series)
    Unread --> Completed: Reads single chapter (one-shot or finale of completed series)

    Starting --> InProgress: More than 2 chapters read or advances past chapter 3
    Starting --> Completed: Reaches final chapter of a completed series
    Starting --> Completed: Manually marked as completed

    InProgress --> Completed: Reaches final chapter of a completed series
    InProgress --> Completed: Manually marked as completed

    Completed --> InProgress: Manually unmarked (more than 2 read or past chapter 3)
    Completed --> Starting: Manually unmarked (early chapters only)

    Starting --> Unread: Removed from history
    InProgress --> Unread: Removed from history
    Completed --> Unread: Removed from history
```
