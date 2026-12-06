# 08 — Testing, Verification & Quality Assurance Report

All test outcomes below were verified by executing the frozen post-Phase 8 repository suites directly (`[VERIFIED: TEST]`) and inspecting `e2e/*.spec.js`, `backend/tests/**`, `frontend/src/test/**`, and `intelligence/tests/test_intelligence.py` (`[VERIFIED: CODE]`), plus read-only inspection of the live local development environment (`[VERIFIED: LIVE]`).

---

## 1. Automated Verification Summary (Frozen Post-Phase 8 Baseline)

| Suite / Check | Exact Command Executed | Result | Passed | Failed | Skipped | Duration | Scope & Environment |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| **Python Intelligence Unit Tests** | `pytest intelligence/tests` | **PASSED** | **6** | 0 | 0 | `4.18s` | `intelligence/tests/test_intelligence.py` (offline pure Python + `numpy`/`sklearn`). |
| **Backend ESLint** | `npm --prefix backend run lint` | **PASSED** (exit `0`) | — | 0 | — | — | `backend/src/**` & `backend/tests/**` static lint rules. |
| **Frontend ESLint** | `npm --prefix frontend run lint` | **PASSED** (exit `0`) | — | 0 | — | — | `frontend/src/**` React hooks & ESLint checks. |
| **Backend Unit + Integration (Vitest)** | `npm --prefix backend test` | **PASSED** | **72** (across **18** files) | 0 | 0 | `121.92s` | `MongoMemoryServer` (`wanderwise` isolated DBs), Supertest against `createApp()`. Mock adapters used for external LLM/email/media. |
| **Frontend Component / RTL (Vitest)** | `npm --prefix frontend test -- --no-file-parallelism` | **PASSED** | **50** (across **11** files) | 0 | 0 | `108.28s` | jsdom + React Testing Library; API modules & Leaflet mocked per test. Sequential flag avoided worker memory pressure. |
| **Frontend Production Bundle** | `npm --prefix frontend run build` | **PASSED** | — | 0 | — | `11.54s` | Vite `v7.3.8` (`vite build`), `2533` modules transformed -> `frontend/dist/`. |
| **Playwright End-to-End** | `npm run test:e2e` | **PARTIAL FAIL** | **6** | **8** | 0 | `3.6m` | `playwright.config.js` (`chrome`, 1 worker, `1280x800` desktop + `390x844` mobile), `e2e/globalSetup.mjs` (`:5058`, `MongoMemoryServer`). |

> **Critical Reporting Discipline:** Because **8 of 14** Playwright E2E runs failed in the frozen state, **full end-to-end verification MUST NOT be reported as 100% passing.** Passed checks are strictly limited to Python unit tests (`6/6`), Backend Vitest (`72/72`), Frontend Vitest (`50/50`), ESLint checks, Frontend build, and **6/14** E2E runs (`phase3`, `phase5`, `phase6`).

---

## 2. Complete Automated Test File Inventory `[VERIFIED: CODE]` & `[VERIFIED: TEST]`

### 2.1 Python Intelligence Suite (`intelligence/tests/test_intelligence.py` — 6 Passed)
1. `test_cold_start_and_budget_recommendation`: Verifies cold-start featured boost and budget filtering (`USD`).
2. `test_similar_destinations_handles_empty_or_missing_metadata`: Handles empty candidate sets and incomplete metadata safely.
3. `test_route_optimization_preserves_fixed_start_and_improves_distance`: Verifies NN + 2-opt tour improvement while pinning fixed start stop.
4. `test_itinerary_optimization_keeps_completed_and_locked_activities`: Preserves `COMPLETED` and `locked=True` activity positions, orders timed slots, and runs coordinate NN on untimed stops.
5. `test_currency_normalization_and_unavailable_rate_disclosure`: Verifies `INR`/`USD` cross-currency budget comparison and explicit `EXCHANGE_RATE_UNAVAILABLE` disclosure for unknown currencies (`ZZZ`).
6. `test_similarity_reflects_activity_tags_and_budget_level`: Verifies Phase 8 `activityTags` & `budgetLevel` vector weights in cosine similarity.

### 2.2 Backend Test Suites (`backend/vitest.config.js`: **18 Files, 72 Tests Passed**)

#### Unit Tests (`backend/tests/unit/` — 4 Files, 14 Tests)
| File | Tests | Verified Scope |
| --- | ---: | --- |
| `destinationSearch.test.js` | 3 | Unicode NFD normalization, prefix tokenization, capped `searchTokens` generation. |
| `email.test.js` | 2 | Mock SMTP transport outbox delivery & HTML escaping (`email.templates.js`). |
| `env.test.js` | 4 | Zod environment schema validation, production secret enforcement, `CURRENCY_EXCHANGE_RATES_JSON` parsing. |
| `expenseMath.test.js` | 5 | Integer minor-unit precision (`USD`, 0-decimal `JPY`), `EQUAL`/`EXACT`/`PERCENTAGE` largest-remainder splits, simplified multi-currency debts. |

#### Integration Tests (`backend/tests/integration/` + `modules/travelData/tests/` — 14 Files, 58 Tests)
| File | Tests | Verified Scope |
| --- | ---: | --- |
| `infrastructure.test.js` | 4 | Health endpoints (`/health/live`, `/health`), Swagger JSON (`/api/docs.json`), Helmet headers, error normalization. |
| `auth.test.js` | 13 | Customer/seller registration, 6-digit OTP verification, Argon2id login, CSRF double-submit & Origin check, opaque refresh rotation, token reuse family revocation, logout, password reset/change invalidation. |
| `rbac.test.js` | 4 | Customer/Seller/Admin route gates, suspended/disabled blocking, `requireVerifiedSeller` gate. |
| `destinations.test.js` | 10 | Public discovery filtering/sorting/prefix search, `2dsphere` proximity, published-only visibility, saved destinations bookmarking/conflict (`409`). |
| `admin.test.js` | 4 | Admin metrics overview, user suspension + sole-admin guard (`LAST_ADMIN_PROTECTION`), destination publish/reject/archive lifecycle, immutable audit logs. |
| `marketplace.test.js` | 3 | Seller onboarding & private doc access, verified seller listing CRUD & material re-moderation reset, inquiry & non-binding booking request lifecycles, notifications. |
| `packages.test.js` | 1 | `FIXED_DEPARTURE` & `FLEXIBLE` `TRAVEL_PACKAGES` creation, submission, approval, public filtering, customer booking, seller acceptance, and explicit `POST /customer/booking-requests/:id/create-trip` itinerary generation. |
| `imageGovernance.test.js` | 2 | Public image upload magic-byte check, admin media verification/rejection & destination propagation, `AI_GENERATED` rejection on provider packages. |
| `trips.test.js` | 4 | Multi-step trip CRUD, UTC `ItineraryDay` generation & out-of-range reconciliation, `OWNER`/`EDITOR`/`VIEWER` RBAC, conflict validation, hashed invitations, comments, archive/restore. |
| `expenses.test.js` | 1 | Trip budget lifecycle, minor-unit expense creation/splitting, optimistic concurrency version guard, voiding, simplified debt settlement, CSV export. |
| `intelligence.test.js` | 3 | Preferences CRUD, deterministic fallback recommendation scoring & similarity, multi-stop routing, day itinerary optimization, feasibility report, feedback recording & cache invalidation. *(Note: runs with Express JS fallback rather than spawning Python `:8000`.)* |
| `ai.test.js` | 3 | Copilot conversation ownership (`IDOR` rejection), mock provider tool calls, RAG scoping, hash-bound write proposal creation & `Confirm`/`Reject` execution, SSE stream framing. |
| `travelData.test.js` *(in `modules/travelData/tests/`)* | 3 | Public & Admin India-first travel knowledge CRUD (`Activity`, `Attraction`, `TravelGuide`, `DestinationBudget`, `SampleItinerary`), moderation gating, provenance stripping (`verificationNotes`). |
| `phase8KnowledgeAi.test.js` | 3 | Phase 8 live RAG sync & stale-chunk pruning across 6 collections, cross-currency recommendation integration, new Copilot travel knowledge tools (`listDestination*`), non-fabrication for nonexistent places. |

### 2.3 Frontend Test Suites (`frontend/src/test/` — 11 Files, 50 Tests Passed)
| File | Tests | Verified Scope |
| --- | ---: | --- |
| `foundation.test.jsx` | 7 | Theme switching (`light`/`dark`/`system`), UI primitives (`Button`, `Input`, `Badge`, `Modal`), public/workspace navigation shells. |
| `auth.test.jsx` | 5 | Login, registration, verification, reset flows, protected route guards, single-flight refresh client wiring. |
| `phase2.test.jsx` | 4 | Discover page search/filters, Destination detail panel, Saved destinations UI, Admin destination review workflow. |
| `phase3.test.jsx` | 7 | Seller onboarding/KYC docs, Seller dashboard KPIs, Seller listing form & moderation resubmit, Marketplace filters/compare, Inquiry & Booking workflows. |
| `phase4.test.jsx` | 5 | 5-step Trip wizard, Trip detail overview & collaboration panel, Itinerary builder activity add/reorder/complete & conflict alert. |
| `phase5.test.jsx` | 3 | Trip expenses CRUD/split calculator, Group balances/settlements panel, Budget alerts & Recharts financial report tab. |
| `phase6.test.jsx` | 2 | TravelPreferences modal & recommendation cards/feedback, Route Planner & Itinerary Optimizer preview/confirm UI. |
| `phase7.test.jsx` | 3 | AI Travel Copilot chat, SSE status, tool-execution indicators, hash-bound confirmation card, and Phase 8 `activityCards` / `guideCards` / `destinationBudgetCards` / `sampleItineraryCards` + verification badges. |
| `uiRealism.test.jsx` | 6 | Landing CTA contrast/layout checks, `TravelImage` fallback handling, completed-trip summary rendering, empty/error states. |
| `travelKnowledgeAndPackages.test.jsx` | 4 | Destination detail Attractions/Guides/Budget/Sample Itinerary tabs, Admin Travel Knowledge management, `FIXED_DEPARTURE` & `FLEXIBLE` package forms & booking-to-trip conversion UI. |
| `visualMediaAndModeration.test.jsx` | 4 | Admin Image Governance tab, Seller media reorder/attribution UI, public provenance & AI-generated label visibility. |

### 2.4 Playwright End-to-End Test Breakdown (`e2e/` — 6 Passed, 8 Failed of 14 Runs)

Playwright executes each spec sequentially against `http://localhost:5178` (Vite) and `http://localhost:5058` (`backend/tests/helpers/e2eServer.mjs` backed by `MongoMemoryServer`), in both `desktop-chrome` (`1280x800`) and `mobile-chrome` (`390x844`) viewports:

| Spec File | Desktop (`1280x800`) | Mobile (`390x844`) | Observed Exact Cause of Failure / Result (`[VERIFIED: TEST]` + `[VERIFIED: CODE]`) |
| --- | --- | --- | --- |
| `e2e/phase2.spec.js` (2 tests/viewport = 4 runs) | **FAIL** (2/2) | **FAIL** (2/2) | 1. Strict-mode duplicate link violation at `:34` & `:143`: `DiscoverPage` renders two exact links for `Kyoto E2E` / `Banff ...` (Featured Destinations `<section>` + main catalog card grid), failing `getByRole('link', { name: ..., exact: true })`.<br>2. Mobile nav strict-mode violation at `:28`: `getByRole('link', { name: 'Discover', exact: true })` matched both the mobile drawer `<nav aria-label="Traveler navigation">` and `<main>`. |
| `e2e/phase3.spec.js` (1 test/viewport = 2 runs) | **PASS** (`16.5s`) | **PASS** (`22.8s`) | Seller onboarding, KYC doc flow, listing moderation, discovery, inquiry, booking request, notification & Recharts analytics passed cleanly on both viewports. |
| `e2e/phase4.spec.js` (1 test/viewport = 2 runs) | **FAIL** (`23.4s`) | **FAIL** (`25.2s`) | `TimeoutError: locator.click: Timeout 15000ms exceeded` waiting for `getByRole('button', { name: /Move Kyoto Tea & Garden Walk E2E up/i })` at `e2e/phase4.spec.js:138` after `selectOption({ index: 1 })` on Marketplace Listing in the shared E2E database. |
| `e2e/phase5.spec.js` (1 test/viewport = 2 runs) | **PASS** (`14.7s`) | **PASS** (`17.5s`) | Budget configuration, multi-mode expense splits, balances, settlements, voiding, CSV export, RBAC & mobile layout passed. |
| `e2e/phase6.spec.js` (1 test/viewport = 2 runs) | **PASS** (`5.6s`) | **PASS** (`7.8s`) | Preferences modal, recommendations, route optimization preview/reject/confirm, feasibility & mobile flow passed. |
| `e2e/phase7.spec.js` (1 test/viewport = 2 runs) | **FAIL** (`16.8s`) | **FAIL** (`17.4s`) | At `e2e/phase7.spec.js:81`, the test prompts `'Recommend mountain adventure destinations'` and asserts `Kyoto E2E` is visible. However, `e2eServer.mjs:127` seeds `Kyoto E2E` with `categories: ['CULTURE', 'HERITAGE']`; after Phase 8 tightened grounded category filtering, the Copilot accurately returned `"No published Wanderwise destinations matched your current filters."` (`recommendDestinations: SUCCESS`, `searchTravelInformation: SUCCESS`). |

---

## 3. Manual, Live-Server & Non-Executed Verification Coverage `[VERIFIED: LIVE]`

1. **Live MongoDB (`wanderwise_dev`) Read-Only Audit:** Verified `33` collections (`35` published destinations [`33` seeded India across `16` states + Kyoto + Manali], `78` verified `MediaAsset` documents, `10` attractions, `11` activities, `4` travel guides, `5` budgets, `3` sample itineraries, `123` synced `AIKnowledgeChunk` vectors, `102` immutable `AuditLog` entries).
2. **Live Phase 8 Copilot & Python Sidecar Check (Pre-Freeze Verification):** Against live `wanderwise_dev` + Python `:8000` + Express `:5000` + Vite `:5173`, verified `weighted_knowledge_scoring_v2` engine activation and 6 Copilot journeys (Jaipur attractions + 3-day itinerary, Munnar daily budget `isEstimate=true`, Leh-Ladakh high-altitude guide, moderate-budget nature recommendations, Jaipur vs Munnar comparison, non-existent `AtlantisCity` non-fabrication), plus headless browser verification (`consoleErrors: []`, `failedResponses: []`, `mobileHorizontalOverflowPx: 0`).
3. **Missing Dedicated Playwright E2E Suites (`[VERIFIED: CODE]`):** No standalone `.spec.js` exists in `e2e/` for **Travel Knowledge (`TravelData`)**, **Fixed/Flexible Provider Packages (`create-trip`)**, **Image Governance**, or **Phase 8 Copilot Knowledge UI**.
4. **External Provider Tests:** Live OpenAI, Gemini, Cloudinary, OSRM, Open-Meteo, and real SMTP servers were **not invoked** during automated Vitest/Playwright runs (all suites use deterministic mock adapters/stubs). `backend/src/scripts/benchmarkDestinationSearch.js` exists in source (`[VERIFIED: CODE]`) but was **not executed** during the read-only audit; benchmark latencies are not claimed.
