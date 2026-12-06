# 09 — Current Status, Travel Knowledge Audit, Limitations & Documentation Discrepancies

This report classifies every implemented component objectively against observed code (`[VERIFIED: CODE]`), executed test suites (`[VERIFIED: TEST]`), and live database inspection (`[VERIFIED: LIVE]`).

---

## 1. Platform Component Readiness Matrix

| Domain / Feature Area | Classification Status | Exact Verified Basis & Scope |
| --- | --- | --- |
| **Core Auth, OTP, RBAC, Password Recovery** | **Working & Verified** *(Minor Auth Security Gaps)* | `auth.test.js` (13/13), `rbac.test.js` (4/4), `auth.test.jsx` (5/5). Gap: non-atomic refresh rotation race, `optionalAuthenticate` skips `passwordChangedAt`, no `jti` blocklist, dead `JWT_REFRESH_SECRET` config. |
| **Destinations, Search, Geospatial & Saved Places** | **Working & Verified** *(E2E Selector Broken)* | `destinations.test.js` (10/10), `destinationSearch.test.js` (3/3), `phase2.test.jsx` (4/4). `e2e/phase2.spec.js` fails on duplicate Featured + Grid links after Featured UI enhancement. |
| **India Travel Knowledge Data Model & Admin Moderation** | **Working & Partial Data** | `travelData.test.js` (3/3), `phase8KnowledgeAi.test.js` (3/3), `travelKnowledgeAndPackages.test.jsx` (4/4). **24/33** Indian destinations lack child attractions/guides/budgets/itineraries; no dedicated E2E spec. |
| **Visual Media Infrastructure & Image Governance** | **Working (Local/Curated) / Cloudinary Adapter** | `imageGovernance.test.js` (2/2), `visualMediaAndModeration.test.jsx` (4/4). **76** curated Wikimedia manifest images + **78** live `VERIFIED` assets. Private KYC doc upload lacks magic-byte/`%PDF-` validation; dev mock adapter drops private doc bytes. |
| **Seller Portal, KYC Docs, Listings & Fixed/Flexible Packages** | **Working & Verified** | `marketplace.test.js` (3/3), `packages.test.js` (1/1), `phase3.test.jsx` (7/7), `e2e/phase3.spec.js` (2/2 PASS). Gap: `MATERIAL_LISTING_FIELDS` omits media/slug/destId; packages lack dedicated Playwright E2E spec. |
| **Trips, Multi-Day Itineraries, Collaboration & Validation** | **Working (Except Voting/Polls)** | `trips.test.js` (4/4), `phase4.test.jsx` (5/5). `e2e/phase4.spec.js` fails (`Move ... up` locator timeout at `:138`). Group polls/voting, packing list & journal remain unbuilt. |
| **Minor-Unit Expenses, Settlements, Budgets & Charts** | **Working & Verified** *(CSV Security Gap)* | `expenseMath.test.js` (5/5), `expenses.test.js` (1/1), `phase5.test.jsx` (3/3), `e2e/phase5.spec.js` (2/2 PASS). Gap: CSV export lacks formula-injection escaping & bypasses single-flight refresh; `getAuthoritativeBudget` unmounted. |
| **Python Recommendation, Similarity & Route Optimizers** | **Working Rule/Heuristic Engine** *(No Trained ML)* | `test_intelligence.py` (6/6 PASS), `e2e/phase6.spec.js` (2/2 PASS). **Zero trained ML models**; `pandas` unused; Express fallbacks diverge mathematically from Python; `PYTHON_INTELLIGENCE_TOKEN` uses dev default if unconfigured. |
| **External Routing / Weather / FX / Email / AI LLM Adapters** | **Dual Live + Mock / Fallback** | OSRM (`routing.provider.js`), Open-Meteo (`weather.provider.js`), static USD reference FX (`currency.js`), Nodemailer SMTP (`email.service.js`), OpenAI/Gemini/Mock LLM (`providers/*.js`). Dev runs rely heavily on mock/reference fallbacks. |
| **AI Travel Copilot, 35 Tools & RAG Engine** | **Working Core / Security & Tool Defects** | `ai.test.js` (3/3), `phase8KnowledgeAi.test.js` (3/3), `phase7.test.jsx` (3/3). **Defective areas:** `ai.routes.js` missing `CUSTOMER` role gate; `createTrip`/`addItineraryActivity`/`updateTrip` write-tool parameter/auth bugs; `ai.context.service.js` reads wrong budget/climate fields; non-blocking injection scan; Gemini key in query param; `e2e/phase7.spec.js` stale fixture category fails `:81`. |
| **8 Shell Routes & Planned Features** | **Incomplete / Placeholder UI or Missing** | `/customer/(recommendations\|groups\|budget\|companion\|support\|profile)` and `/admin/(complaints\|analytics)` render static `WorkspaceShellPage` placeholders; `/contact` has no backend API. |

---

## 2. India-First Travel Knowledge Dataset & Photography Audit `[VERIFIED: CODE]` + `[VERIFIED: LIVE]`

Inspected directly from `backend/src/modules/travelData/seed/` and live `wanderwise_dev`:

### 2.1 Corpus Metrics Summary
- **Seeded Destinations:** **33** Indian destinations spanning **16** states/UTs (`Andaman and Nicobar Islands`, `Arunachal Pradesh`, `Assam`, `Goa`, `Himachal Pradesh`, `Karnataka`, `Kerala`, `Ladakh`, `Maharashtra`, `Meghalaya`, `Rajasthan`, `Sikkim`, `Tamil Nadu`, `Uttar Pradesh`, `Uttarakhand`, `West Bengal`), **7** `destinationType` enums, and **10** category tags. *(Live `wanderwise_dev` has `35` published destinations: these 33 + 2 demo/test fixtures Kyoto & Manali).*
- **Curated Manifest Photography (`curatedMediaManifest.json`):** **76** `CURATED_PHOTOGRAPH` entries with license/attribution/Wikimedia titles (`aiPhotos: 0` inside manifest; live `wanderwise_dev` adds 2 verified demo fixture assets = `78` total `MediaAsset` rows). **100% (`33/33`)** of seeded Indian destinations have verified cover imagery (`30/33` have `>=2` photos; `3` have `1` cover photo: `auli-uttarakhand`, `kaziranga-assam`, `darjeeling-west-bengal`).
- **Activity Taxonomy (`activities.data.js`):** **11** active activities across 8 taxonomy categories.

### 2.2 Per-Destination Knowledge Coverage Breakdown
| Coverage Tier | Destinations | Attractions (`10`) | Guides (`4`) | Budgets (`5`) | Itineraries (`3`) |
| --- | --- | ---: | ---: | ---: | ---: |
| **Full Knowledge Coverage (All 4 modules)** | `jaipur-rajasthan` (2 attr), `munnar-kerala` (1 attr), `leh-ladakh-india` (1 attr) | 4 | 3 | 3 | 3 |
| **Partial Knowledge Coverage (1–3 modules)** | `shillong-sohra-meghalaya` (A1/G1/B1), `hampi-karnataka` (A1/B1), `aurangabad-ajanta-ellora` (A1), `kaziranga-assam` (A1), `varanasi-uttar-pradesh` (A1), `havelock-island-andaman` (A1) | 6 | 1 | 2 | 0 |
| **Cover Metadata & Curated Photos ONLY (0 Child Knowledge Records)** | **24 destinations** (`shimla-himachal-pradesh`, `dharamshala-mcleod-ganj`, `spiti-valley-himachal`, `rishikesh-uttarakhand`, `nainital-uttarakhand`, `auli-uttarakhand`, `udaipur-rajasthan`, `jaisalmer-rajasthan`, `jodhpur-rajasthan`, `alleppey-kerala`, `wayanad-kerala`, `fort-kochi-kerala`, `north-goa-india`, `south-goa-india`, `coorg-kodagu-karnataka`, `mysuru-karnataka`, `ooty-coonoor-tamil-nadu`, `mahabalipuram-tamil-nadu`, `madurai-tamil-nadu`, `mahabaleshwar-panchgani`, `gangtok-sikkim`, `pelling-sikkim`, `tawang-arunachal-pradesh`, `darjeeling-west-bengal`) | 0 | 0 | 0 | 0 |

- **Provenance State Limitation:** In `seedTravelData.js:333,394,427,502`, seeded child attractions, guides, budgets, and sample itineraries are initialized with `sourceMetadata.verificationStatus: 'UNVERIFIED'` (`publicationStatus: 'PUBLISHED'`), causing Copilot `KnowledgeVerificationBadge` chips to treat them as unverified/planning estimates until moderator review.

---

## 3. Master Technical Debt & Defect Register `[VERIFIED: CODE]`

### 3.1 Security & Backend Integrity Defects
1. **Missing magic-byte / PDF signature validation on KYC docs (`High`):** `uploadPrivateVerificationDocument` (`media.service.js:352-416`) checks MIME string only; omits `verifyImageBufferSignature` & `%PDF-` signature validation, and stores unsanitized `file.originalname`.
2. **Production default shared secret (`High`):** `env.js:42` defaults `PYTHON_INTELLIGENCE_TOKEN` to `'wanderwise_internal_dev_secret_key'` without blocking it in `NODE_ENV=production`.
3. **AI route RBAC & write-tool schema/auth mismatches (`High`):** `ai.routes.js` lacks `authorizeRoles('CUSTOMER')`; `ai.tool.registry.js` maps wrong parameter names on `createTrip` (`travelersCount`/`budget.total` vs `travelerCount`/`budget.estimatedTotal`) and `addItineraryActivity` (`category` vs `activityType`), and `updateTrip.preAuthorize` permits `EDITOR` whereas `trip.service.js` requires `OWNER`.
4. **Non-atomic confirmation & refresh rotation races (`Medium`):** `confirmActionProposal` (`ai.tool.executor.js:215-265`) and `refreshUserSession` (`auth.service.js:324-400`) read-then-save instead of using atomic `findOneAndUpdate`.
5. **AI prompt-injection & redaction gaps (`Medium`):** `ai.orchestrator.js` logs `injectionScan.flagged` without blocking/auditing, leaves `recentMessages`/`activeTrip.title`/`memorySummary` un-wrapped, sends unredacted prompt text externally, and `gemini.provider.js:19` puts `AI_API_KEY` in URL `?key=`. `ai.tool.executor.js` hashes unredacted args before storing redacted args (`payloadHash` mismatch risk).
6. **CSV formula injection (`Medium`):** `exportExpensesCsv` (`expense.service.js:1122-1174`) omits formula prefix escaping (`=`, `+`, `-`, `@`, `\t`, `\r`).
7. **Auth/JWT & CSRF edge gaps (`Medium`):** `optionalAuthenticate` ignores `passwordChangedAt`; `jwt.sign`/`verify` omit explicit `algorithms: ['HS256']`; no `jti` denylist on logout; expired refresh tokens log `'rotated'`; `JWT_REFRESH_SECRET` is dead config; `csrf.middleware.js` skips Origin check when both `Origin` & `Referer` are absent; `ww_csrf_token` is unbound to user identity.
8. **Media, Moderation, Audit & Standalone DB gaps (`Medium`/`Low`):** Unvalidated URL protocol on `Trip`/`Activity` `coverImage.url` (`trip.validation.js`); `MATERIAL_LISTING_FIELDS` (`seller.service.js:22-35`) omits media/slug/destinationId; `getMarketplaceCategories` omits verified-seller filter; missing `AuditLog` entries on private verification/receipt reads (`audit.service.js` `/code/i` strips `tripCode`); standalone MongoDB runs multi-document operations non-transactionally; single-node rate limits + 6 unbounded `Map` caches; Swagger UI exposed unauthenticated in production.

### 3.2 Data Science & Copilot Intelligence Limitations
1. **`pandas` declared but unused:** Listed in `intelligence/requirements.txt` (`3.1.1` installed), zero imports anywhere.
2. **No trained ML or offline IR evaluator:** Ranking is a manual linear score (`DEFAULT_WEIGHTS` sum = `1.05`); similarity uses exact lowercase attribute vectors (`climate:<full_prose>` rarely matches); no NDCG/Precision@K eval harness or user-behavior feedback weight learning exists.
3. **Express vs Python fallback divergence:** JS fallbacks apply `featured` outside cold start, alter `history_affinity` (`0.15` vs `0.09`), drop `metadata_completeness`, omit 2-opt swaps, and omit untimed Haversine ordering.
4. **Copilot User Context Field Bug (`ai.context.service.js:47-51`):** Reads non-existent `maxBudgetPerDay`, `currency`, `preferredClimates` on `TravelPreference` instead of `preferredBudget.*` and `preferredClimate`, starving Copilot context of saved user budget/climate preferences.
5. **RAG scaling cap & static tables:** `ai.retrieval.service.js:792` caps chunk scan at `2000`; `currency.js` uses static planning FX rates; `mock_routing_adapter` uses fixed average speeds (`55 / 15 / 4.8 km/h`).

### 3.3 Frontend UI, Token & State Limitations
1. **8 Placeholder routes (`WorkspaceShellPage`):** 6 customer routes (`/customer/recommendations`, `/groups`, `/budget`, `/companion`, `/support`, `/profile`) + 2 admin routes (`/admin/complaints`, `/admin/analytics`).
2. **Static Contact page & missing blueprint features:** `ContactPage` has no backend endpoint; Group Voting/Polls (`PRODUCT_BLUEPRINT`), Packing List & Travel Journal (`PAGE_AND_NAVIGATION_BLUEPRINT`) do not exist.
3. **Token & primitive bugs:** Undefined utility classes (`text-ink-muted` [29+ places], `border-border-subtle`, `rounded-pill`, `rounded-panel`); `Button` missing `size="sm"` (`80` call sites fallback to `md`); `Badge` missing `tone="danger"`/`variant="brand"` (`6` sites fallback to `neutral`); `Modal` missing focus trap/focus return/Portal; `7` raw `<img>` tags omitting `loading="lazy"`; `MediaManager` `aria-label` left/right mismatch on up/down reorder buttons.
4. **Client refresh bypass:** `sendAiMessageStream` (`ai.api.js`) and `handleExportCsv` (`FinancialReportPanel.jsx`) invoke raw `fetch()` directly and bypass `apiClient.js`'s single-flight 401 token refresh.

---

## 4. Documentation vs Actual Source Code Discrepancies `[VERIFIED: CODE]`

| Documentation File | Claimed State in Docs | Actual Verified Repository Reality |
| --- | --- | --- |
| `README.md` (`:9`) | States `"Current Phase: Phase 3 — Seller Portal & Marketplace Workflows"` and references Phase 1–2 API docs. | Repository is post-Phase 8 (`v0.10.0`), spanning Phases 0–8 + Travel Knowledge + Visual Media + Package Bookings. |
| `backend/README.md` (`:1-20`) | Describes only Phase 1 `auth/` and `users/` modules. | Backend actually holds **15** feature modules (`142` files, `33` collections, `200` API/Docs endpoints). |
| `intelligence/README.md` (`:5`) | States `"No AI or ML endpoints are implemented in the foundation phase"` and describes `pandas` data prep. | `server.py` implements 5 active HTTP endpoints (`scoring`, `similarity`, `routing_optimizer`, `itinerary_optimizer`); `pandas` is unused. |
| `frontend/` *(missing README)* | No `frontend/README.md` exists in the repository. | `frontend/` contains `123` source files, `45` pages, `69` routes, and `11` Vitest test suites. |
| `backend/src/docs/openapi.js` | Serves OpenAPI `v0.1.0` (`82` paths, `97` operations). | Stops at Phase 4 (`trips`); completely omits Expenses (`Phase 5`), Recommendations/Routing (`Phase 6`), AI Copilot (`Phase 7/8`), Travel Knowledge, and Admin Media routes (**103+** live endpoints undocumented in Swagger). |
| `PROJECT_STATUS.md` | Marks Phases 0–8 `"Completed"` and lists `"Group Travel, Invitations & Polls"` as `Completed (Membership/Invitations)`. | Omits failing E2E tests (`8/14` failed in `phase2`, `phase4`, `phase7`), unused `pandas`, zero trained ML models, unimplemented Group Polls, AI write-tool bugs, `8` `WorkspaceShellPage` placeholders, and `24/33` India destinations lacking child knowledge records. |
| `DATABASE_ARCHITECTURE.md` / `API_ARCHITECTURE.md` / `TESTING_STRATEGY.md` | Contains older Phases 1–3 detailed tables with appended summary blocks for Phases 4–8; does not document updated total counts (`33` collections, `200` endpoints) or post-Phase 8 E2E failures. | Full schema/API reality requires consulting source code directly (resolved by Document 06 & Document 08 of this audit). |
