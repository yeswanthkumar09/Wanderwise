# WANDERWISE — MASTER PROJECT TECHNICAL AUDIT & EVIDENCE REPORT

**Project Identity:** WANDERWISE — Intelligent Full-Stack Smart Travel Planning and Recommendation Platform  
**Audit Freeze Baseline:** Post-Phase 8 (`CHANGELOG.md` `v0.10.0`, `2026-12-04`)  
**Audit Scope:** Strict read-only inspection & verification across Full-Stack Engineering, Data Science & AI, and Cybersecurity  
**Workspace Constraint Honored:** Zero application code, database records, environment files, or pre-existing documentation modified during audit.

> **Honest Verdict:** Wanderwise is a **feature-rich, modularly architected full-stack + AI + rule-intelligence platform** (`33` MongoDB collections, `200` API/Docs endpoints + `/media/public/*`, `45` React pages, `35` Copilot tools, `128` unit/component/integration tests passing), **NOT yet production-hardened**. Shipping requires remediating **3 high-severity security gaps**, fixing **8 failing Playwright E2E runs (`phase2`, `phase4`, `phase7`)**, resolving Copilot write-tool/preference mapping bugs, expanding Swagger (`82 -> 200` paths/ops), and populating child knowledge for `24/33` seeded Indian destinations.

---

## 1. Navigation Index of Audit Deliverables (`12` Reports)

| # | Report Title | Focus & Contents | File Link |
| --- | --- | --- | --- |
| **M** | **Master Project Audit** *(this document)* | Executive summary, domain scorecards, system metrics, test & security rollup | [MASTER_PROJECT_AUDIT.md](./MASTER_PROJECT_AUDIT.md) |
| **01** | Project Overview & Tech Stack | Repo structure, exact runtime/package versions, `pandas` unused verdict | [01_PROJECT_OVERVIEW_AND_STACK.md](./01_PROJECT_OVERVIEW_AND_STACK.md) |
| **02** | Full-Stack Implementation | 45 React pages, 69 routes, Zustand/CSS tokens, 12 functional modules, UI defects | [02_FULLSTACK_IMPLEMENTATION.md](./02_FULLSTACK_IMPLEMENTATION.md) |
| **03** | Data Science & AI Implementation | Python scoring/similarity/NN+2opt/itinerary formulas, RAG (`256`-dim), **35 AI tools** | [03_DATA_SCIENCE_AND_AI_IMPLEMENTATION.md](./03_DATA_SCIENCE_AND_AI_IMPLEMENTATION.md) |
| **04** | Cybersecurity Implementation | Defense controls (Argon2id, HS256 JWT, opaque refresh family, CSRF, AI confirmations) & **High/Medium gaps** | [04_CYBERSECURITY_IMPLEMENTATION.md](./04_CYBERSECURITY_IMPLEMENTATION.md) |
| **05** | System Architecture | Three-tier topology, Mermaid sequence flows, single-flight refresh, bundle sizes (`vite build`), 6 caches | [05_SYSTEM_ARCHITECTURE.md](./05_SYSTEM_ARCHITECTURE.md) |
| **06** | Database & API Reference | ER diagram, all **33 MongoDB collections + 2 sub-schemas**, all **200 API/Docs endpoints + static media** | [06_DATABASE_AND_API_REFERENCE.md](./06_DATABASE_AND_API_REFERENCE.md) |
| **07** | Phase-Wise Implementation History | Phase 0 through Phase 8 milestones, artifacts, verifications & gaps | [07_PHASE_WISE_IMPLEMENTATION_HISTORY.md](./07_PHASE_WISE_IMPLEMENTATION_HISTORY.md) |
| **08** | Testing & Verification Report | Full executed test matrix (`pytest`, Vitest BE/FE, ESLint, Vite build, **Playwright 6 pass / 8 fail** + live checks) | [08_TESTING_AND_VERIFICATION_REPORT.md](./08_TESTING_AND_VERIFICATION_REPORT.md) |
| **09** | Current Status & Limitations | Readiness matrix, 33-destination India dataset & photography audit, technical debt & doc discrepancies | [09_CURRENT_STATUS_AND_LIMITATIONS.md](./09_CURRENT_STATUS_AND_LIMITATIONS.md) |
| **10** | Future Roadmap `[PROPOSED]` | P0–P3 Full-Stack, Data Science & Cybersecurity remediation and growth plans | [10_FUTURE_ROADMAP.md](./10_FUTURE_ROADMAP.md) |
| **11** | Source File & Evidence Index | Exact inventory of all backend (`142`), frontend (`123`), Python (`9`), E2E (`7`) & test files | [11_SOURCE_FILE_AND_EVIDENCE_INDEX.md](./11_SOURCE_FILE_AND_EVIDENCE_INDEX.md) |

---

## 2. Executive Platform Metrics (`[VERIFIED: CODE]`, `[VERIFIED: LIVE]`)

| Layer / Asset Dimension | Verified Audit Measurement |
| --- | --- |
| **Backend (`backend/`)** | `142` source files (`15` Express routers across `13` `.routes.js` files), `19` test/helper files (`18` Vitest suites total), **200** registered API/Docs routes + `/media/public/*` static route; `82` OpenAPI paths / `97` operations (`v0.1.0`). |
| **Frontend (`frontend/`)** | `123` source files, **45** page components, **69** `<Route>` entries across `5` layouts, `11` Vitest/RTL suites (`50` tests), Vite build `11.54s` (`2533` modules, lazy-split `vendor-charts 413.01 KB`, `vendor-leaflet 146.00 KB`). |
| **Python Sidecar (`intelligence/`)** | `9` files (`7` `.py`: `server.py`, `scoring.py`, `similarity.py`, `routing_optimizer.py`, `itinerary_optimizer.py`, `__init__.py`, `test_intelligence.py`), `pytest` (`6` tests). `Node v24.11.1`, `Python 3.13.3`, `NumPy 2.5.5`, `scikit-learn 1.9.1`, `pandas 3.1.1` *(unused)*. |
| **MongoDB (`wanderwise_dev` v8.2.2)** | **33** collections (`35` published destinations [`33` seeded Indian across `16` states + `2` fixtures], `78` verified `MediaAsset` rows [`76` curated Wikimedia manifest photos], `11` activities, `10` attractions, `4` guides, `5` budgets, `3` sample itineraries, `123` `AIKnowledgeChunk` vectors, `102` immutable `AuditLog` entries). |
| **AI Copilot (`modules/ai/`)** | `35` registered tools (`26` `READ`, `9` hash-bound `WRITE`), `256`-dim MD5 hashed n-gram RAG (`hashed_ngram_v1`), OpenAI/Gemini/OpenAI-compatible/Mock LLM + Open-Meteo/Mock weather adapters. |

---

## 3. Domain Maturity & Risk Scorecard

| Domain | Strengths (`[VERIFIED: CODE]` / `[VERIFIED: TEST]`) | Critical Gaps Blocking Production (`[VERIFIED: CODE]` / `[VERIFIED: TEST]`) |
| --- | --- | --- |
| **Full-Stack Web Engineering** | Clean 15-module Express monolith; Zod `.strict()` DTOs; integer minor-unit financial math (`expense.math.js`); Fixed & Flexible provider package booking->trip workflows; React 19 lazy routing + `TravelImage` fallbacks; `122/122` unit/component/integration tests passing (`backend` `72` + `frontend` `50`). | **8/14 Playwright E2E failures** (`phase2` strict-mode Featured+Grid link collision; `phase4` Move button timeout; `phase7` unseeded category match); **8 `WorkspaceShellPage` placeholder routes**; `ContactPage` has no backend API; `Group Polls` unbuilt; Tailwind token drift (`text-ink-muted`, `border-border-subtle`, `Button size="sm"`, `Badge tone="danger"`); standalone DB drops transactions; stale READMEs/OpenAPI. |
| **Data Science & AI** | Transparent Python HTTP sidecar (`:8000`) + deterministic JS fallback; cross-currency FX normalization with unavailable-rate disclosure (`currency.js`); `scikit-learn` L2 cosine similarity; NN+2-opt multi-stop routing; live-verified `weighted_knowledge_scoring_v2` & 6-collection RAG pruning; `6/6` `pytest` passing. | **Zero trained ML models** (`scoring.py` uses manual weights summing `1.05`); `pandas` declared & installed (`3.1.1`) yet unused; Python vs JS fallback math diverges; **Copilot preference bug** (`ai.context.service.js:47-51` reads wrong field names); **write-tool contract bugs** (`createTrip`, `addItineraryActivity`, `updateTrip`); **24/33** Indian destinations have zero child attractions/guides/budgets/itineraries (`9` populated start `UNVERIFIED`); linear `2000`-chunk scan cap. |
| **Cybersecurity** | Argon2id (`64 MiB`), short-lived HS256 JWT in memory, single-flight SHA-256 rotating refresh sessions with `familyId` reuse detection, Origin+double-submit CSRF on cookie endpoints, immutable `AuditLog`, `PRIVATE` `authenticated` 60s Cloudinary signed URLs, hash-bound `AIActionProposal` confirmations. | **High:** Missing magic-byte/`%PDF-` check on private seller KYC docs; hardcoded `PYTHON_INTELLIGENCE_TOKEN` dev default allowed in prod; missing `authorizeRoles('CUSTOMER')` on `/api/v1/ai/*`.<br>**Medium:** Non-atomic refresh rotation & confirmation races; non-blocking prompt-injection scan & unredacted external prompts (`AI_API_KEY` in Gemini query `?key=`); CSV formula injection; unvalidated Trip/Activity `coverImage.url`; `optionalAuthenticate` skips `passwordChangedAt`; unpinned JWT algorithms & no `jti` denylist; Swagger UI public in prod. |

---

## 4. Verification Execution Summary (`[VERIFIED: TEST]` + `[VERIFIED: LIVE]`)

| Suite | Result | Counts |
| --- | --- | --- |
| `pytest intelligence/tests` | **PASSED** | `6 passed, 0 failed, 0 skipped` (`4.18s`) |
| `npm --prefix backend run lint` & `frontend run lint` | **PASSED** | Exit `0` |
| `npm --prefix backend test` | **PASSED** | `18 files, 72 tests passed, 0 failed, 0 skipped` (`121.92s`) |
| `npm --prefix frontend test -- --no-file-parallelism` | **PASSED** | `11 files, 50 tests passed, 0 failed, 0 skipped` (`108.28s`) |
| `npm --prefix frontend run build` | **PASSED** | Built cleanly in `11.54s` (`2533` modules) |
| `npm run test:e2e` (`Playwright`, `1280x800` + `390x844`) | **PARTIAL FAIL** | **`6 passed`** (`phase3` x2, `phase5` x2, `phase6` x2), **`8 failed`** (`phase2` x4, `phase4` x2, `phase7` x2), `0 skipped` (`3.6m`) |
| Live Stack Check (`wanderwise_dev`, `:8000`, `:5000`, `:5173`) | **PASSED** | Read-only Mongo `33`-collection audit + 6 Copilot/Python knowledge prompts verified cleanly with `0` console errors and `0px` mobile horizontal overflow. *(Background servers subsequently stopped; not running at final handoff.)* |

---

## 5. Immediate Pre-Production Remediation Checklist (`[PROPOSED]`)

1. **[Security - P0]** Add `%PDF-`/image binary header verification in `uploadPrivateVerificationDocument`; ban dev default `PYTHON_INTELLIGENCE_TOKEN` when `isProduction === true`; gate `ai.routes.js` with `authorizeRoles('CUSTOMER')`; move Gemini key out of query URL; neutralize CSV formula cells (`=`, `+`, `-`, `@`); wrap all Copilot context inside `<untrusted_data>` & fix `confirmActionProposal`/`refreshUserSession` atomicity.
2. **[Quality & AI Bugs - P0]** Fix `ai.context.service.js` `preferredBudget`/`preferredClimate` mapping and `createTrip`/`addItineraryActivity`/`updateTrip` AI tool contracts; repair `e2e/phase2.spec.js`, `phase4.spec.js`, `phase7.spec.js` and add E2E specs for Packages, Travel Knowledge, Image Governance, and Phase 8.
3. **[UI & Data Completeness - P1]** Fix `Button size="sm"`, `Badge tone="danger"`, undefined CSS utilities (`text-ink-muted`, `border-border-subtle`, `rounded-pill`), and `ai.api.js`/`FinancialReportPanel.jsx` raw `fetch()` refresh bypass; populate curated child attractions/guides/budgets/itineraries across the remaining `24/33` Indian destinations; update `openapi.js`, `README.md`, `backend/README.md`, `intelligence/README.md`, and `PROJECT_STATUS.md`.
