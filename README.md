<div align="center">
  <img src="frontend/public/icon-192.png" alt="Koma Logo" width="112" />

  <h1>Koma — Manga Reader</h1>
  <p><strong>A multi-source Progressive Web App (PWA) for reading manga and manhwa smoothly across mobile and desktop, with cross-device sync.</strong></p>

  <p>
    <a href="https://bpedrazav.github.io/koma-manga-reader/">
      <img src="https://img.shields.io/badge/Live_Demo-Open_Koma_Manga_Reader-E63946?style=for-the-badge&logo=githubpages&logoColor=white" alt="Live Demo — Open Koma Manga Reader" height="36" />
    </a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Version-1.2.0-111111?style=for-the-badge" alt="Version 1.2.0" height="30" />
    <img src="https://img.shields.io/badge/PWA-iOS_%26_Desktop-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white" alt="PWA" height="30" />
    <img src="https://img.shields.io/badge/Bilingual-EN_%2F_ES-E63946?style=for-the-badge" alt="Bilingual EN / ES" height="30" />
  </p>

  <p>
    <a href="https://bpedrazav.github.io/koma-manga-reader/">Live App</a> ·
    <a href="#what-is-koma">Overview</a> ·
    <a href="#interface-preview">Preview</a> ·
    <a href="#core-features">Features</a> ·
    <a href="#distributed-architecture--decoupled-microservice">Architecture</a> ·
    <a href="#content-sources--apis">Content Sources</a> ·
    <a href="#languages--tech-stack">Languages &amp; Stack</a> ·
    <a href="docs/DIAGRAMS.md">Diagrams</a> ·
    <a href="https://github.com/bpedrazav/koma-es-scraper">Scraper Microservice</a>
  </p>
</div>

---

## What is Koma?

**Koma** is a Progressive Web App (PWA) built to deliver a clean, distraction-free manga and manhwa reading experience on both **mobile (including iOS home-screen installation with `safe-area-inset` handling)** and **desktop**.

**Live deployment:** https://bpedrazav.github.io/koma-manga-reader/

Instead of bouncing readers out to external websites or settling for incomplete translations, Koma **aggregates multiple APIs and backup servers**, merges chapter lists across providers while prioritizing chapters that load natively inside the built-in reader, offers full **English and Spanish** localization (including cached Spanish synopsis translation), and keeps **favorites and reading history synchronized across devices**.

---

## Interface Preview

| Home — Curated Shelves | Series Detail & Resume |
| :---: | :---: |
| <img src="docs/screenshots/home.png" alt="Home screen showing curated manga shelves" width="100%" /> | <img src="docs/screenshots/manga-detail.png" alt="Black Clover detail page with Resume CTA and last-read chapter highlight" width="100%" /> |
| **Immersive Reader** | **Reading History** |
| <img src="docs/screenshots/reader.png" alt="Built-in manga reader displaying Black Clover chapter 0" width="100%" /> | <img src="docs/screenshots/history.png" alt="Reading history page with status filters and Resume buttons" width="100%" /> |
| **Mainstream Ranking** | **Discover & Filters** |
| <img src="docs/screenshots/ranking.png" alt="Mainstream manga popularity ranking view" width="100%" /> | <img src="docs/screenshots/discover.png" alt="Discover view with category, status, genre, and letter filters" width="100%" /> |
| **Synced Favorites** | **Featured Series** |
| <img src="docs/screenshots/favorites.png" alt="Favorites page with saved manga" width="100%" /> | <img src="docs/screenshots/featured.png" alt="Featured manga catalog grid" width="100%" /> |

---

## Core Features

| Module | Description |
| :--- | :--- |
| **Curated Home Shelves** | Home screen organized into non-overlapping horizontal carousels: *Popular Now*, *Top Rated*, *Action & Shōnen*, *Romance*, *Fantasy*, *Comedy*, *Completed Series*, and *Ongoing Hits*. |
| **Discover & Ranking** | Full-text search, filters by category, status, genre, and letter (`A–Z`), configurable pagination (`20` / `30` / `48` / `60`), and a mainstream popularity ranking powered by AniList + MangaDex. |
| **Series Detail Page** | Blurred cover backdrop, auto-translated synopses (cached server-side), localized tags and statuses, chapter language selector (`English` / `Spanish` / `All`), scrollable thumbnail chapter list, and AniList-powered similar manga recommendations. |
| **Immersive Reader** | Cinema-dark reader with two layouts (*Scroll* and *Page*), switchable image quality (*Data Saver* / *Original*), keyboard shortcuts, touch tap zones, automatic image retry with fallback, and seamless prev/next chapter navigation. |
| **Smart Reading History (`/history`)** | Automatic progress tracking with filter tabs (*All*, *Starting*, *In Progress*, *Completed*), auto-detection when finishing a completed series, direct **Resume** CTA on both detail pages and history cards, and read-chapter indicators. |
| **Accounts & Sync** | Local email/password authentication (`scrypt`), **Google OAuth 2.0**, and **GitHub OAuth**. Favorites and reading history merge once on first sign-in on a device and sync continuously with MongoDB Atlas. |
| **Settings & i18n (`/settings`)** | Dedicated settings route with *Dark* / warm-paper *Light* theme switching, instant *English* / *Spanish* interface switching, account and deletion controls, open-source repository link, and app version (`v1.2.0`). |

---

## Distributed Architecture & Decoupled Microservice

Koma runs as a decoupled **three-part ecosystem** designed to isolate responsibilities, tolerate upstream provider outages, and keep deployments independent:

1. **Frontend PWA (`frontend/`):** Static React SPA hosted on GitHub Pages. Manages routing, bilingual UI, instant `localStorage` caching, shared auth state (`useSyncExternalStore`), and conflict-safe cross-device synchronization for favorites and reading history.
2. **Primary Backend (`backend/`):** Express 5 REST API hosted on Render. Orchestrates MongoDB Atlas persistence, OAuth 2.0 / JWT sessions, MangaDex, AniList, Google Translate, English backup scrapers, and SSRF-protected image/cover proxies.
3. **Spanish Scraper Microservice ([`koma-es-scraper`](https://github.com/bpedrazav/koma-es-scraper)):** Lives in its **own standalone repository** completely decoupled from the primary backend (running on Render with optional Cloudflare Worker support). It encapsulates all scraping and image proxying for Spanish sources (`Comick.art`, `ManhwaWeb`, `AnzManga25`, and `Olympus`), so upstream HTML changes or outages never take down core Koma services.

```mermaid
flowchart LR
    U["Reader (iOS / Desktop PWA)"] --> FE["Frontend (GitHub Pages)"]
    FE --> BE["Primary Backend (koma-backend / Render)"]
    BE --> DB["MongoDB Atlas (koma.users)"]
    BE --> APIs["Direct APIs (MangaDex, AniList, Translate)"]
    BE --> EN["EN Backups (WeebCentral, MangaPill)"]
    BE --> MS["ES Microservice (koma-es-scraper)"]
```

For the full technical blueprint, see **[`docs/DIAGRAMS.md`](docs/DIAGRAMS.md)**, which contains 7 Mermaid diagrams:

- System Architecture Overview
- Database Schema (MongoDB Atlas) & Client `localStorage` ER Diagram
- User Journey & Navigation Flow
- Multi-Provider Chapter Merge Pipeline
- OAuth 2.0 & Cross-Device Sync Sequence Diagram
- Class & Module Diagram (Frontend, Backend & Microservice)
- Reading History State Machine

---

## Content Sources & APIs

Koma does not rely on a single provider. Whenever a series has missing chapters, gaps, or external-only links, the backend merges results from multiple sources automatically:

| Source / API | Service Layer | Role in Koma |
| :--- | :--- | :--- |
| **MangaDex API** | Primary Backend | Core catalog, metadata, volume covers, tags, chapter feeds, and `at-home` page servers. |
| **AniList GraphQL API** | Primary Backend | Mainstream popularity ranking, accurate similar-manga recommendations, and catalog fallback when MangaDex is unavailable. |
| **Google Translate** | Primary Backend | Automatic cached Spanish synopsis translation when native Spanish descriptions are missing. |
| **Comick.art** (`es-419` & `es`) | `koma-es-scraper` | Primary Spanish & Latin American Spanish source, queried in parallel with ManhwaWeb and AnzManga25. |
| **ManhwaWeb** | `koma-es-scraper` | Parallel Spanish provider focused on popular manga and manhwa. |
| **AnzManga25** | `koma-es-scraper` | Parallel Spanish provider filling chapter gaps. |
| **Olympus** | `koma-es-scraper` | Fallback Spanish provider invoked when the parallel sources return no chapters. |
| **WeebCentral & MangaPill** | Primary Backend | English backup providers filling missing or external-only chapters. |

---

## Languages & Tech Stack

### Languages

<p>
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" height="34" />
  <img src="https://img.shields.io/badge/CSS-663399?style=for-the-badge&logo=css&logoColor=white" alt="CSS" height="34" />
  <img src="https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white" alt="HTML5" height="34" />
  <img src="https://img.shields.io/badge/GraphQL-E10098?style=for-the-badge&logo=graphql&logoColor=white" alt="GraphQL" height="34" />
  <img src="https://img.shields.io/badge/YAML-CB171E?style=for-the-badge&logo=yaml&logoColor=white" alt="YAML" height="34" />
  <img src="https://img.shields.io/badge/JSON-000000?style=for-the-badge&logo=json&logoColor=white" alt="JSON" height="34" />
  <img src="https://img.shields.io/badge/Markdown-000000?style=for-the-badge&logo=markdown&logoColor=white" alt="Markdown" height="34" />
</p>

| Language | Role Across the Ecosystem |
| :--- | :--- |
| **TypeScript / TSX** | Powers the entire frontend, primary backend, backup scrapers, and the standalone `koma-es-scraper` microservice. |
| **CSS3** | Custom design system with dark and warm-paper light themes, responsive mobile-first layout, and iOS `safe-area-inset` support. |
| **HTML5** | SPA entry shell, PWA metadata, OpenGraph tags, and iOS/desktop touch icons. |
| **GraphQL** | Queries against the AniList public API for mainstream rankings, recommendations, and catalog fallback. |
| **YAML** | GitHub Actions deployment workflow and Render service blueprint definitions. |
| **JSON / WebManifest** | Package manifests, TypeScript/linter configurations, and installable PWA manifest. |
| **Markdown + Mermaid** | Descriptive project documentation and rendered architecture, ER, flow, sequence, class, and state diagrams. |

### Frameworks, Platforms & Infrastructure

<p>
  <img src="https://img.shields.io/badge/React_19-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 19" height="32" />
  <img src="https://img.shields.io/badge/Vite_8-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 8" height="32" />
  <img src="https://img.shields.io/badge/React_Router_7-CA4245?style=for-the-badge&logo=reactrouter&logoColor=white" alt="React Router 7" height="32" />
  <img src="https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js" height="32" />
  <img src="https://img.shields.io/badge/Express_5-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express 5" height="32" />
  <img src="https://img.shields.io/badge/MongoDB_Atlas-47A248?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB Atlas" height="32" />
  <img src="https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker" height="32" />
  <img src="https://img.shields.io/badge/GitHub_Actions-2088FF?style=for-the-badge&logo=githubactions&logoColor=white" alt="GitHub Actions" height="32" />
  <img src="https://img.shields.io/badge/GitHub_Pages-222222?style=for-the-badge&logo=githubpages&logoColor=white" alt="GitHub Pages" height="32" />
  <img src="https://img.shields.io/badge/Render-46E3B7?style=for-the-badge&logo=render&logoColor=black" alt="Render" height="32" />
  <img src="https://img.shields.io/badge/Cloudflare_Workers-F38020?style=for-the-badge&logo=cloudflareworkers&logoColor=white" alt="Cloudflare Workers" height="32" />
</p>

| Layer | Technologies |
| :--- | :--- |
| **Frontend (PWA)** | React 19, TypeScript, Vite 8, React Router 7, CSS custom properties, Lucide Icons, Web App Manifest, Oxlint |
| **Primary Backend** | Node.js (ESM), Express 5, TypeScript, CORS, Cookie Parser, Dotenv, JSON Web Tokens (`jsonwebtoken`), `crypto.scrypt` |
| **ES Microservice** | Node.js (ESM), Express 5, TypeScript, Docker, Wrangler / Cloudflare Workers (optional mirror) |
| **Database & Auth** | MongoDB Atlas (official `mongodb` v8 driver), local JSON fallback for dev, Google OAuth 2.0, GitHub OAuth |
| **Hosting & CI/CD** | GitHub Pages, GitHub Actions, Render Web Services (`render.yaml`) |

---

## Security & Deployment

- **Authentication & Sessions:** Signed 30-day JWTs accepted via `Authorization: Bearer` (taking precedence over `HttpOnly` / `Secure` / `SameSite` cookies), paired with `scrypt` password hashing and constant-time comparison (`timingSafeEqual`).
- **API Hardening:** Defensive HTTP headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`), separate per-IP rate limiters (auth, OAuth, favorites, history, images, and general API), and strict server-side sanitization for favorites and reading history arrays before writing to MongoDB.
- **SSRF-Safe Image Proxies:** HTTPS-only validation and explicit hostname allowlists in both `koma-backend` and `koma-es-scraper`, `Content-Type: image/*` enforcement, and a `15 MB` response cap in the scraper proxy.
- **Continuous Delivery:** Pushing to `main` automatically deploys the frontend to **GitHub Pages** (via GitHub Actions on `frontend/**` changes) and updates **Render** (`koma-backend`), while `koma-es-scraper` maintains its own independent deployment pipeline.

---

## Ecosystem Structure

```text
koma/
├── frontend/                  # SPA + PWA (React 19 + TypeScript + Vite 8)
│   ├── public/                # PWA icons, SVG favicon, manifest.webmanifest
│   └── src/
│       ├── components/        # MangaCard, ShelfCarousel
│       ├── hooks/             # useAuth, useFavorites, useReadingHistory
│       ├── lib/               # API client (Bearer token support) & app version
│       ├── pages/             # Catalog, Auth, History, Favorites, MangaDetail, Reader, Settings
│       ├── types/             # Shared TypeScript domain interfaces
│       ├── i18n.ts            # EN/ES dictionary, shelf/status/origin/tag translators
│       ├── App.tsx            # Navigation shell, routes, theme state
│       └── App.css            # Responsive mobile-first styles & themes
├── backend/                   # Orchestrator API (Node.js + Express 5 + TypeScript)
│   └── src/
│       ├── providers/         # externalEs (microservice client), weebcentral, mangapill
│       ├── auth.ts            # Local auth, OAuth 2.0, MongoDB, favorites & history sync
│       ├── mangadex.ts        # Catalog, details, chapters, ES translation, recommendations
│       ├── fallback.ts        # AniList GraphQL catalog fallback
│       ├── security.ts        # HTTP security headers & per-IP rate limiters
│       └── index.ts           # REST routes, chapter merger & image proxies
├── docs/
│   ├── screenshots/           # UI preview screenshots embedded in README
│   └── DIAGRAMS.md            # System, ER, user flow, sequence, class & state diagrams
├── .github/workflows/         # Automated GitHub Pages deployment
└── render.yaml                # Render blueprint for koma-backend

koma-es-scraper/               # Standalone repository (Spanish chapter microservice)
└── src/
    ├── sources/               # Comick, ManhwaWeb, AnzManga25 & Olympus
    ├── index.ts               # Express server (/health, /chapters, /pages, /image)
    └── worker.ts              # Optional Cloudflare Workers adapter
```
