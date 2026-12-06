# 05 — System Architecture, Execution Flows, Performance & Optimization Audit

All facts below are `[VERIFIED: CODE]` except live bundle sizes which are `[VERIFIED: TEST]` from the production `vite build` output (`11.54s`), and live counts `[VERIFIED: LIVE]`.

---

## 1. High-Level Architectural Topology (`[VERIFIED: CODE]`)

Wanderwise implements a **Three-Tier Modular Monolith + Sidecar Intelligence Architecture**:

```mermaid
flowchart LR
  subgraph Client["Frontend SPA (React 19 + Vite, :5173)"]
    UI["Pages & Components (45 pages, 69 routes)"]
    Zustand["Zustand Stores (useAuthStore in-memory JWT, Theme, Layout)"]
    APIClient["apiClient.js (Single-flight Refresh + X-CSRF-Token)"]
    UI --> Zustand --> APIClient
  end

  subgraph Backend["Express Modular Monolith (:5000)"]
    Perimeter["Helmet · CORS · 100kb Limit · CookieParser · IP Rate Limits"]
    Routes["15 Modular Routers (196 routes + 4 App/Docs + /media/public)"]
    Services["Domain Services + Media/Email + Currency + Guardrails"]
    AIOrch["AI Orchestrator + RAG Service + 35-Tool Executor"]
    ClientLib["intelligence.client.js (3s timeout + JS fallback)"]
    Perimeter --> Routes --> Services
    Routes --> AIOrch
    Services --> ClientLib
  end

  subgraph Sidecar["Python Intelligence Service (:8000)"]
    PyServer["ThreadingHTTPServer (X-Internal-Service-Token)"]
    PyAlgo["scoring.py · similarity.py (scikit-learn) · routing_optimizer.py · itinerary_optimizer.py"]
    PyServer --> PyAlgo
  end

  subgraph Persistence["Data & External Integrations"]
    Mongo[("MongoDB 8.2.2 (33 Collections + Indexes)")]
    Cloudinary["Cloudinary / Local Disk Mock (Public & Private Signed URLs)"]
    SMTP["Nodemailer SMTP / Mock Outbox"]
    ExtAPIs["OSRM Routing · Open-Meteo Weather · OpenAI / Gemini / Mock LLM"]
  end

  APIClient -- "HTTPS/REST + HttpOnly Cookies + SSE" --> Perimeter
  ClientLib -- "POST /internal/* (or JS Fallback)" --> PyServer
  Services --> Mongo
  AIOrch --> Mongo
  Services --> Cloudinary
  Services --> SMTP
  Services --> ExtAPIs
  AIOrch --> ExtAPIs
```

### 1.1 Architectural Patterns & Transaction Model
- **Modular Feature Layout (`backend/src/modules/`):** Each module encapsulates `<domain>.model.js`, `<domain>.validation.js` (Zod), `<domain>.service.js`, `<domain>.controller.js`, and `<domain>.routes.js` (`travelData` also isolates DB queries into `travelData.repository.js`).
- **Two-Layer Single-Flight Session Sequence (`useAuthStore.js` + `apiClient.js` + `auth.service.js`):**
  ```mermaid
  sequenceDiagram
    participant Browser as React SPA (Memory Access JWT)
    participant Client as apiClient.js
    participant API as Express /api/v1/auth
    participant DB as MongoDB RefreshSession
    Browser->>Client: Parallel API calls (expired JWT)
    Client-->>API: Concurrent requests -> 401 TOKEN_EXPIRED
    Note over Client: Single-flight activeRefreshPromise deduplicates calls
    Client->>API: 1x POST /auth/refresh (HttpOnly ww_refresh_token + X-CSRF-Token)
    API->>DB: Lookup sha256(token), check revokedAt & familyId
    alt Valid active token
      API->>DB: Issue next token in familyId, mark parent revokedReason="rotated"
      API-->>Client: 200 { accessToken, user } + rotated Set-Cookie
      Client-->>Browser: Replay queued requests with new Bearer JWT
    else Reused already-revoked token
      API->>DB: Revoke all sessions in familyId (revokedReason="reuse_detected")
      API-->>Client: 401 TOKEN_REUSE_DETECTED + clearSession()
    end
  ```
- **Resilient Optional Transactions (`database/connection.js`, `trips/trip.helpers.js`):**
  - `runWithOptionalTransaction` probes `db.admin().command({ hello: 1 })` for replica-set or `mongos` support; `withOptionalTransaction` checks `topology.description.type`. On standalone local `mongod` or `MongoMemoryServer`, both gracefully execute operations sequentially without opening a Mongo session.
- **Dual-Engine Graceful Degradation (`intelligence.client.js`, `recommendation.service.js`, `routing.service.js`):**
  - Express delegates recommendation scoring, cosine similarity, NN+2-opt multi-stop routing, and day itinerary optimization to Python (`3000 ms` timeout) and automatically executes deterministic JS fallbacks on timeout/unavailability. *(See Document 03 for exact Python vs JS fallback scoring/routing divergences.)*

---

## 2. Performance, Bundle Splitting, Caching & Database Optimization Audit

### 2.1 Measured Frontend Production Bundle (`npm --prefix frontend run build`) `[VERIFIED: TEST]`
Built with Vite `v7.3.8` in `11.54s` (`2533` modules transformed):

| Bundle Chunk (`frontend/dist/assets/`) | Uncompressed Size (KB) | Gzip Size (KB) | Load Strategy (`App.jsx`, `vite.config.js`) |
| --- | ---: | ---: | --- |
| `vendor-charts` (`recharts`, `d3-*`, `victory-vendor`) | `413.01 KB` (`422.92 kB` Vite printout) | `114.03 KB` | Lazy-loaded ONLY on `SellerAnalyticsPage` or `TripExpensesPage` "Report" tab. |
| `vendor-react` (`react`, `react-dom`, `react-router`) | `255.91 KB` (`262.05 kB`) | `83.36 KB` | Eager core framework chunk. |
| `vendor-leaflet` (`leaflet`) | `146.00 KB` (`149.51 kB`) + `14.68 KB` CSS | `43.30 KB` + `6.38 KB` | Lazy-loaded ONLY when mounting `DestinationMap`, `ItineraryMap`, or `RouteMap`. |
| `vendor-motion` (`framer-motion`) | `124.04 KB` (`127.01 kB`) | `41.75 KB` | Eager chunk (imported by `App.jsx` `MotionConfig`, `Modal`, `Card`, `SidebarNav`). |
| App Core Entry (`index.js` + `index.css`) | `86.58 KB` JS + `37.23 KB` CSS | `24.63 KB` JS | Eager app shell + `LandingPage`. |
| Largest Lazy Feature Chunks (`TripExpensesPage`, `AiCopilotPage`, `ItineraryBuilderPage`, `SellerListingFormPage`, `TripDetailPage`, `AdminTravelKnowledgePage`) | `19.68 KB` – `33.45 KB` each | `5.53 KB` – `9.33 KB` each | Route-level `React.lazy()` (`44` of `45` pages split). |

### 2.2 Measured & Configured Backend Optimizations `[VERIFIED: CODE]`
1. **Route & Image Splitting:** `44/45` pages use `React.lazy`; `TravelImage.jsx` sets `loading={priority ? 'eager' : 'lazy'}` & `decoding="async"` (except `7` raw `<img>` tags identified in Doc 02).
2. **Indexed Destination Prefix Search (`destination.search.js`, `destination.model.js`, `benchmarkDestinationSearch.js`):**
   - `buildDestinationSearchTokens()` normalizes diacritics (Unicode NFD) and pre-computes lowercase word prefixes (`minLen 1`, capped at `150` tokens per doc) inside a `select: false` `searchTokens` field backed by compound `{ status: 1, searchTokens: 1 }`. `destination.service.js` scores multi-word `relevance` via `$addFields`/`$match` aggregation without full-table regex scans (`DESTINATION_SEARCH_FALLBACK_ENABLED` supports legacy transition).
3. **Summary Projection Discipline:** Discovery and list endpoints (`destination.service.js:listPublicDestinations`, `marketplace.service.js:listPublicListings`, `travelData.repository.js:findPublishedDestinations`) omit heavy `gallery` and multi-day `itinerary` arrays from list payloads.
4. **Pagination:** Server-enforced bounded `page` & `limit` across destinations, travel data, marketplace listings (`max 50`), inquiries/bookings, expenses, comments (`100`), notifications, AI conversations/messages (`100`), and admin tables/audit logs.
5. **In-Memory Caching (`Map` + TTL):**
   - `recommendationCache` & `similarityCache`: `5 min` TTL (`recommendation.cache.js`), invalidated on user preferences/feedback and destination/travelData moderation mutations.
   - `routeCache` & `matrixCache`: `15 min` TTL (`routing.provider.js`).
   - `retrievalCache`: `2 min` TTL (`ai.retrieval.service.js`), invalidated on doc ingest/remove/sync.
   - `weatherCache`: `30 min` TTL (`weather.provider.js`).
   - *Limitation:* All 6 caches lack `maxSize`/LRU eviction bounds and cross-instance invalidation.
6. **RAG Candidate Cap (`ai.retrieval.service.js:792`) & Benchmark Harness:** Candidate scan capped at `2000` chunks (live `wanderwise_dev` has `123` chunks); scaling past `2000` chunks would truncate linear cosine scan unless `$text` pre-filtering or vector indexing is added. *(Benchmark script `benchmarkDestinationSearch.js` exists in source `[VERIFIED: CODE]`, not executed during audit to avoid heavy synthetic compute; exact benchmark timings are not claimed.)*
