# 01 — Project Overview, Repository Structure & Technology Stack

**Project Name:** WANDERWISE — Intelligent Full-Stack Smart Travel Planning and Recommendation Platform  
**Audit Freeze Baseline:** Post-Phase 8 (`CHANGELOG.md` `v0.10.0`, dated `2026-12-04`)  
**Engineering Domains:** Full-Stack Web Engineering · Data Science & Artificial Intelligence · Cybersecurity  
**Geographic Data Focus:** India-first structured travel knowledge base with schema support for international destinations (`country`, `countryCode`)

> **Evidence Key Used Across All Audit Documents:**  
> `[VERIFIED: CODE]` Direct source code inspection · `[VERIFIED: TEST]` Executed automated tests · `[VERIFIED: LIVE]` Executed against live dev servers/MongoDB · `[HISTORICAL: DOCS]` Reported in historical docs (`CHANGELOG.md`, `PROJECT_STATUS.md`) · `[INFERRED: ARCH]` Architectural inference · `[PROPOSED]` Future recommendation

---

## 1. Repository Structure Summary `[VERIFIED: CODE]`

Git commit history is unavailable in the workspace (`git log` returned no commits); chronology and structure below are established from source inspection and project documentation (`CHANGELOG.md`, `PROJECT_STATUS.md`).

| Directory / File | Count / Scope | Architectural Responsibility |
| --- | --- | --- |
| Root directory (`/`) | Config + **13** `.md` docs + `package.json`, `playwright.config.js` | Monorepo orchestration scripts (`package.json`), Playwright E2E runner (`playwright.config.js`), and architectural/process documentation. |
| `frontend/` | Vite/React app (`src/`: **123** files; `index.html`, `tailwind.config.js`, `vite.config.js`, `postcss.config.js`, `eslint.config.js`, `package.json`, `dist/`, `public/`) | Single-Page Application (SPA) implementing Public, Authentication, Customer, Seller, and Admin workspaces; 45 page components, 69 route entries (`App.jsx`), CSS-variable theme tokens, Zustand state management, Leaflet maps, Recharts analytics, and 11 Vitest/RTL test suites (`frontend/src/test/`). |
| `backend/` | Express modular monolith (`src/`: **142** files; `tests/`: **19** files; `uploads/`, `.env.example`, `eslint.config.js`, `vitest.config.js`, `package.json`, `README.md`) | REST API & business logic organized into **15 feature modules** under `backend/src/modules/` plus cross-cutting config, database lifecycle, security middleware, OpenAPI docs (`swagger-ui-express`), media/email services, maintenance scripts, and 18 Vitest + Supertest integration/unit test files. |
| `intelligence/` | Python 3 service (`7` `.py` files: `6` in `app/`, `1` in `tests/`; `requirements.txt`, `README.md`) | Dedicated internal HTTP microservice (`127.0.0.1:8000`) authenticated via `X-Internal-Service-Token`, executing recommendation scoring, scikit-learn cosine similarity, Haversine nearest-neighbor + 2-opt multi-stop routing, and day itinerary optimization. |
| `e2e/` | **7** files (`globalSetup.mjs` + `phase2.spec.js`–`phase7.spec.js`) | End-to-end Playwright browser tests spawning isolated ephemeral backend (`:5058`, `MongoMemoryServer` `wanderwise_e2e`) and Vite dev server (`:5178`) across `desktop-chrome` (`1280x800`) and `mobile-chrome` (`390x844`). |

### Backend Directory Responsibilities (`backend/src/`) `[VERIFIED: CODE]`

| Subpath | Responsibility |
| --- | --- |
| `app.js`, `server.js` | Express application factory (`createApp`), middleware ordering, module router mounts, error fallback, graceful HTTP + MongoDB shutdown. |
| `config/env.js` | Zod environment validation (`validateEnv`, `getEnv`, `resetEnvCache`), production placeholder checks, `CURRENCY_EXCHANGE_RATES_JSON` parsing. |
| `database/connection.js` | Mongoose connection, `strictQuery: true`, replica-set vs standalone transaction detection (`runWithOptionalTransaction`), DB readiness probe. |
| `middleware/` | JWT authentication & RBAC (`auth.middleware.js`), Origin/Referer + double-submit CSRF (`csrf.middleware.js`), in-memory rate limits (`rateLimit.middleware.js`), Zod validation (`validate.middleware.js`), error normalization (`error.middleware.js`). |
| `docs/openapi.js` | OpenAPI 3.0 JSON spec served at `/api/docs.json` & Swagger UI at `/api/docs` (**82** paths / **97** operations, covering Phases 1–4 only). |
| `services/` | `media.service.js` & `media.validation.js` (Multer v2, magic-byte validation, Cloudinary authenticated/public adapter + mock storage); `email.service.js` & `email.templates.js` (Nodemailer SMTP + in-memory mock outbox). |
| `utils/` | `AppError.js`, `asyncHandler.js`, `crypto.js` (SHA-256, CSPRNG tokens/OTP, timing-safe equal), `logger.js` (Pino redaction), `currency.js` (reference exchange-rate normalization). |
| `scripts/` | `acquireCuratedMedia.js`, `auditImages.js`, `backfillDestinationSearchTokens.js`, `benchmarkDestinationSearch.js`, `seedFixtureDestinations.js`. |
| `modules/auth/`, `users/` | Account registration, 6-digit email verification OTP, password recovery, Argon2id hashing, opaque rotating refresh sessions, user profiles. |
| `modules/destinations/` | Destination catalog, `searchTokens` builder (`destination.search.js`), public/admin lifecycle, `SavedDestination`, `MediaAsset`, `mediaItemSchema`. |
| `modules/travelData/` | India-first knowledge models (`Activity`, `Attraction`, `DestinationBudget`, `TravelGuide`, `SampleItinerary`, `provenance.schema.js`), public/admin APIs, seed pipeline (`seedTravelData.js`), curated manifest. |
| `modules/sellers/`, `marketplace/` | Seller onboarding, private verification doc refs, verified-seller listing CRUD, `packageDetails` (`FIXED_DEPARTURE`/`FLEXIBLE`), inquiries, non-binding booking requests, `ACCEPTED` booking -> personal `Trip` conversion. |
| `modules/trips/`, `expenses/` | Collaborative trips (`OWNER`/`EDITOR`/`VIEWER`), day-by-day itineraries, conflict validation, invitations, threaded comments, minor-unit expense splitting, simplified settlements, `TripBudget`, deterministic budget intelligence, CSV export. |
| `modules/recommendations/`, `routing/`, `intelligence/` | `TravelPreference`, `RecommendationFeedback`, TTL caches, OSRM/mock routing provider, Python HTTP client (`callPythonIntelligence`) with deterministic JS fallbacks. |
| `modules/ai/` | `AIConversation`, `AIMessage`, `AIActionProposal`, `AIToolExecution`, `AIKnowledgeChunk`, OpenAI/Gemini/Mock adapters, Open-Meteo/mock weather, RAG ingestion/retrieval/sync, guardrails, 35-tool registry & executor, orchestrator, eval suite. |
| `modules/admin/`, `audit/`, `notifications/` | Platform metrics, user governance, seller verification queue, listing moderation, immutable `AuditLog`, deduplicated `Notification` delivery. |

---

## 2. Exact Technology Stack Audit `[VERIFIED: CODE]`

Runtime environment verified directly during audit: **Node.js `v24.11.1`**, **npm `11.6.2`**, **Python `3.13.3`**, **MongoDB Community Server `8.2.2`**.

### A. Full-Stack Technologies

#### Frontend (`frontend/package.json`)
| Technology | Declared Version | Purpose | Exact Code Location | Notable Implementation Example |
| --- | --- | --- | --- | --- |
| **React & React DOM** | `^19.0.0` | UI rendering (`StrictMode`, `Suspense`, `lazy`) | `frontend/src/main.jsx`, `App.jsx`, all pages/components | 44 lazy-loaded route components (`App.jsx`); `LandingPage` loaded eagerly. |
| **Vite** | `^6.1.1` (`@vitejs/plugin-react` `^4.3.4`, built with `v7.3.8` resolved by Vite) | Dev server, `/api` & `/media` proxy, Rollup bundler, Vitest config | `frontend/vite.config.js` | Manual chunk separation (`vendor-charts`, `vendor-leaflet`, `vendor-motion`, `vendor-react`) + `vite build`. |
| **JavaScript (ES Modules / JSX)** | ES2024 | Application implementation language | `frontend/src/**/*.{js,jsx}` | Pure JavaScript (`package.json` `"type": "module"`, JSX syntax, no TypeScript compiler). |
| **Tailwind CSS (+ PostCSS, Autoprefixer)** | `^3.4.17` | Utility styling mapped to CSS variables | `frontend/tailwind.config.js`, `src/styles/tokens.css`, `src/index.css` | `darkMode: ['class', '[data-theme="dark"]']`; custom semantic & brand scales. |
| **React Router (`react-router-dom`)** | `^7.2.0` | Client-side routing & protected role routes | `frontend/src/App.jsx`, `ProtectedRoute.jsx`, navigation components | 69 `<Route>` entries across Public, Auth, Customer, Seller, Admin shells. |
| **Zustand** | `^5.0.3` | Lightweight reactive state stores | `frontend/src/stores/useAuthStore.js`, `useThemeStore.js`, `useLayoutStore.js` | In-memory access tokens (`useAuthStore`), theme & sidebar collapse (`localStorage`). |
| **Framer Motion** | `^12.4.7` | Reduced-motion-aware transitions & dialogs | `App.jsx`, `Card.jsx`, `Modal.jsx`, `SidebarNav.jsx` | `<MotionConfig reducedMotion="user">` + `AnimatePresence` mobile drawer & modal. |
| **Lucide React** | `^0.475.0` | Vector icon library (`aria-hidden` UI icons) | Imported in **65** files (`TopBar.jsx`, `TravelImage.jsx`, etc.) | Consistent semantic UI icons across cards, navs, and forms. |
| **Leaflet** | `^1.9.4` | Interactive OpenStreetMap tile maps | `utils/leafletMap.js`, `DestinationMap.jsx`, `ItineraryMap.jsx`, `RouteMap.jsx` | Lazy-loaded canvas/DOM maps with coordinate fallback notices when coordinates are absent. |
| **Recharts** | `^2.15.1` | Responsive data visualization charts | `SellerAnalyticsPage.jsx`, `FinancialReportPanel.jsx` | `BarChart` (listing engagement & category spending) and `PieChart` (inquiry/booking breakdown); lazy-loaded. |

#### Backend (`backend/package.json`)
| Technology | Declared / Runtime Version | Purpose | Exact Code Location | Notable Implementation Example |
| --- | --- | --- | --- | --- |
| **Node.js (ES Modules)** | Runtime `v24.11.1` | Server runtime using native `fetch` & `node:crypto` | `backend/src/**` (`"type": "module"`) | Native Web Fetch calls Python service, OSRM, Open-Meteo, OpenAI, and Gemini REST APIs without extra HTTP client libs. |
| **Express.js** | `^4.21.2` | Modular REST API routing & middleware | `backend/src/app.js`, `modules/*/*.routes.js` | **15** feature routers + static `/media/public` + SSE streaming endpoint. |
| **MongoDB & Mongoose** | MongoDB `8.2.2`, Mongoose `^8.9.5` | Document persistence, indexing & schema guards | `backend/src/database/connection.js`, 33 `*.model.js` files | GeoJSON `2dsphere` + `text` + compound `searchTokens` indexes, TTL session cleanup, schema immutability hooks. |
| **Zod** | `^3.24.2` | Strict schema validation for env, HTTP requests & AI tool args | `config/env.js`, `validate.middleware.js`, `*.validation.js`, `ai.tool.registry.js` | Strips/rejects unknown fields via `.strict()`, normalizes error `details`, validates 35 AI tool schemas. |
| **Swagger UI Express** | `^5.0.1` | Interactive API Explorer | `app.js` (`/api/docs`, `/api/docs.json`), `backend/src/docs/openapi.js` | Documents 82 Paths / 97 Operations (`version: '0.1.0'`). |
| **Nodemailer** | `^6.10.0` | SMTP email transport with mock test/dev fallback | `backend/src/services/email.service.js` | Transactional OTP verification, reset alerts, welcome, marketplace & trip emails (`mockOutbox[]` in mock mode). |
| **Cloudinary** | `^2.5.1` | Public/authenticated private cloud asset hosting | `backend/src/services/media.service.js` | Signed 60s URLs for `authenticated` private verification docs/receipts, plus local disk mock mode (`uploads/public`). |
| **Multer** | `^2.0.0` | In-memory multipart file parsing | `backend/src/services/media.service.js` | `memoryStorage()`, 5 MB file limit, 1 file per request. |
| **Argon2** | `^0.41.1` | Password hashing (`Argon2id`) | `backend/src/modules/auth/auth.service.js` | 64 MiB memory cost (`65536`), `timeCost: 3`, `parallelism: 1` (`argon2id`). |
| **jsonwebtoken** | `^9.0.2` | Stateless short-lived access JWTs | `auth.service.js`, `auth.middleware.js` | 15m default expiry, `sub`/`role`/`jti`/`iss`/`aud` claims (`HS256`). |
| **helmet, cors, cookie-parser, express-rate-limit** | `^8.0.0`, `^2.8.5`, `^1.4.7`, `^7.5.0` | HTTP security headers, origin whitelist, cookies, throttling | `app.js`, `rateLimit.middleware.js`, `ai.routes.js` | Origin-restricted CORS with credentials, HttpOnly refresh cookie parsing, IP rate limiting. |
| **Pino & dotenv** | `^9.6.0`, `^16.4.7` | Structured redacted logging & env loading | `utils/logger.js`, `config/env.js` | Automatic path redaction (`authorization`, `cookie`, `password`, `token`, etc.). |

#### Development & Testing Tools
| Tool | Version / Scope | Purpose | Location |
| --- | --- | --- | --- |
| **Vitest** | `^3.0.7` (Backend & Frontend) | Unit & integration test runner | `backend/vitest.config.js`, `frontend/vite.config.js` |
| **Supertest** | `^7.0.0` | In-process HTTP assertions against `createApp()` | `backend/tests/integration/*.test.js`, `travelData.test.js` |
| **MongoMemoryServer** | `^10.1.4` | Ephemeral isolated MongoDB (`8.2.2` system binary / download) | `backend/tests/helpers/testDb.js`, `e2eServer.mjs`, `benchmarkDestinationSearch.js` |
| **React Testing Library / user-event / jest-dom / jsdom** | `^16.2.0` / `^14.6.1` / `^6.6.3` / `^26.0.0` | Component & page integration tests | `frontend/src/test/*.test.jsx` |
| **Playwright (`@playwright/test`)** | `^1.50.1` | Cross-viewport Chrome E2E automation | `playwright.config.js`, `e2e/globalSetup.mjs`, `e2e/phase2.spec.js`–`phase7.spec.js` |
| **ESLint** | `^9.20.0` | Static code quality linting | `backend/eslint.config.js`, `frontend/eslint.config.js` |

### B. Data Science & AI Technologies (Implemented vs Declared) `[VERIFIED: CODE]`
| Package / Component | Installed Version | Actually Imported & Used? | Usage Summary |
| --- | --- | --- | --- |
| **Python (`ThreadingHTTPServer`)** | `3.13.3` (stdlib) | **Yes** (`server.py`, `scoring.py`, `routing_optimizer.py`, `itinerary_optimizer.py`) | Internal HTTP microservice on `:8000` handling recommendations, similarity, route & itinerary optimization. |
| **NumPy** | `2.5.5` | **Yes** (`intelligence/app/similarity.py`) | Builds dense feature vectors for metadata similarity computation. |
| **scikit-learn (`cosine_similarity`)** | `1.9.1` | **Yes** (`intelligence/app/similarity.py` only) | Computes vector cosine similarity (`sklearn.metrics.pairwise.cosine_similarity`). **Zero trained ML models exist** (`No .fit()`, no regression/classification training code). |
| **pytest** | `9.2.0` | **Yes** (`intelligence/tests/test_intelligence.py`) | Unit tests for scoring, currency normalization, similarity, routing, and itinerary optimization (6 tests). |
| **Pandas** (`pandas>=2.2.0` in `requirements.txt`) | `3.1.1` | **NO — Unused Dependency** | Declared in `intelligence/requirements.txt` and mentioned in stale `intelligence/README.md`, but **not imported anywhere** in `intelligence/` or `backend/`. |
| **Custom Vector RAG & LLM Adapters** | Node.js ESM (`256`-dim MD5 n-gram hashing + REST adapters) | **Yes** (`backend/src/modules/ai/`) | Deterministic hashed n-gram embeddings (`hashed_ngram_v1`), OpenAI/OpenAI-compatible SSE, Gemini REST, and deterministic mock adapter (`mock.provider.js`). |
