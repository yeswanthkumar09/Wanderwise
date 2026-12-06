# 03 — Data Science, Algorithms, Intelligence & AI Copilot Audit

> **Critical Domain Classification (`[VERIFIED: CODE]`):**  
> Wanderwise's Data Science and AI stack consists **exclusively** of: (1) **deterministic weighted multi-criteria scoring** (`scoring.py`, `recommendation.service.js`), (2) **L2-normalized feature-vector cosine similarity** (`similarity.py` via `scikit-learn`), (3) **combinatorial routing/scheduling heuristics** (`routing_optimizer.py`, `itinerary_optimizer.py`), and (4) **hashed n-gram vector RAG + tool-calling LLM orchestration** (`modules/ai/`).  
> **No supervised/unsupervised ML model training pipeline (`model.fit`, weights checkpointing, offline dataset split, or offline Precision@K/NDCG evaluator) exists anywhere in the repository.** Furthermore, `pandas` is declared in `intelligence/requirements.txt` (`3.1.1` installed) but is **never imported or executed**.

---

## 1. Python Intelligence Service Architecture (`intelligence/`)

- **Runtime & Server (`intelligence/app/server.py`, Python `3.13.3`):** Stdlib `ThreadingHTTPServer` bound to `127.0.0.1:${PORT:-8000}`. Authenticates internal Express requests via header `X-Internal-Service-Token` (`401 UNAUTHORIZED_INTERNAL_CALL` on mismatch; defaults to `'wanderwise_internal_dev_secret_key'`). `_read_json()` caps request body at `2,000,000` bytes and requires JSON object payloads.
- **Routes:** `GET /health`, `POST /internal/recommendations/score`, `POST /internal/recommendations/similar`, `POST /internal/routing/optimize`, `POST /internal/itinerary/optimize`.
- **Express Bridge (`backend/src/modules/intelligence/intelligence.client.js`):** `callPythonIntelligence()` uses `AbortSignal.timeout(3000)` and checks `body?.success && typeof body?.data === 'object'`. Any network failure, HTTP `>=400`, or schema error triggers transparent deterministic JS fallback without failing user requests.

---

## 2. Deep Algorithm Audit (`[VERIFIED: CODE]` + `[VERIFIED: TEST]`)

### 2.1 Weighted Knowledge Recommendation Scoring
- **Source Files:** `intelligence/app/scoring.py` (`score_destinations`, `"weighted_knowledge_scoring_v2"`), `backend/src/modules/recommendations/recommendation.service.js` (`fallbackScoreDestinations`, `"express_deterministic_knowledge_fallback_v2"`), `backend/src/utils/currency.js` (`normalizeCurrencyAmount`, `normalizeBudgetRange`).
- **Problem Definition:** Given `N` published `Destination` summaries enriched with published `Attraction`, `DestinationBudget`, and `SampleItinerary` metadata, rank and filter destinations matching a user's `TravelPreference`, query constraints, `SavedDestination` history, and `RecommendationFeedback`.
- **Input:** `{ destinations[], preferences, signals, exchangeRates, weights, limit }`.
- **Pipeline & Mathematical Formulation:**
  1. **Cold-start detection:** `is_cold_start = not(explicit_prefs or savedCategories or relevantDestinationIds)`.
  2. **Hard pre-filters (executed strictly before ranking; increments `filteredOutCount`):**
     - Excludes `dismissedDestinationIds`, `excludedCategories` intersections, and `excludedCountries`.
     - Enforces query constraints: `filterCategory` against `dest.categories ∪ attractionCategories`, `filterActivityTag` against `dest.activityTags ∪ attractionActivityTags`, and `filterBudgetLevel` against `dest.budgetLevel || verifiedBudget.budgetLevel`.
     - **Currency Normalization (`_normalize_budget_amount`, `currency.js`):** Converts `indicativeBudget.{minPerDay,maxPerDay}` (falling back to `verifiedBudget.dailyTotalEstimate`) from source currency $c_s$ to user target currency $c_t$:
       $$\text{converted}(a, c_s \to c_t) = \operatorname{round}\!\left(\frac{a}{r[c_s]} \cdot r[c_t],\; 2\right)$$
       where `r` is the configured USD-base reference table (`DEFAULT_USD_REFERENCE_RATES`: `USD: 1, INR: 85, EUR: 0.92, GBP: 0.79, JPY: 154, AUD: 1.54, CAD: 1.4, CHF: 0.88, SGD: 1.34, THB: 34.5`, overridable via `CURRENCY_EXCHANGE_RATES_JSON`). If either rate is absent or `<= 0`, returns `status = 'EXCHANGE_RATE_UNAVAILABLE'`, **never compares raw numbers across currencies**, does not filter the destination out on budget, and discloses skipped comparison in `reasons`.
     - Hard budget cutoff: excludes candidate when `maxBudgetPerDay` is present, conversion succeeded, and `est_min > maxBudgetPerDay`.
  3. **Additive Score (`scoring.py` `DEFAULT_WEIGHTS` sum = `1.05`):**
     $$\text{Score}(d) = \max\!\Big(0,\; w_{\text{cat}} f_{\text{cat}} + w_{\text{style}} f_{\text{style}} + w_{\text{act}} f_{\text{act}} + w_{\text{bud}} f_{\text{bud}} + w_{\text{dur}} f_{\text{dur}} + w_{\text{clim}} f_{\text{clim}} + w_{\text{hist}} f_{\text{hist}} + f_{\text{fb}} + w_{\text{comp}} f_{\text{comp}} + f_{\text{attr}} + f_{\text{cold}}\Big)$$
     - `category_match` (`0.28`): $\min\!\left(1.0,\, \frac{|\text{destCats} \cap \text{prefCats}| + 0.5\,|\text{attrExtraCats}|}{\max(1, |\text{prefCats}|)}\right)$
     - `style_match` (`0.18`): $\frac{|\text{destCats} \cap \text{styleCats}|}{\max(1, |\text{styleCats}|)}$ via 10-entry `STYLE_TO_CATEGORIES` map
     - `activity_match` (`0.12`): $\frac{|\text{allTags} \cap \text{targetTags}|}{\max(1, |\text{targetTags}|)}$
     - `budget_fit` (`0.15`): `1.0 * 0.15` if normalized `est_max <= maxBudget`, `0.5 * 0.15` if `est_min <= maxBudget`, or `0.8 * 0.15` if `preferredBudgetLevel` matches and `maxBudget` is unset
     - `duration_fit` (`0.10`): `0.10` on `typicalDurationDays` overlap, else `0.09` if any published `SampleItinerary.durationDays` falls inside `[pref_min_days, pref_max_days]`
     - `climate_match` (`0.08`): substring match of `preferredClimate` inside `dest.climate` (now mapped from `climateInfo.summary`)
     - `history_affinity` (`0.09`): $\frac{|\text{destCats} \cap \text{savedCats}|}{\max(1, |\text{savedCats}|)}$
     - Feedback adjustments: `+0.15` (`relevantDestinationIds`), `-0.25` (`notRelevantDestinationIds`)
     - `metadata_completeness` (`0.05`): fraction of 7 metadata fields populated
     - Published attraction backing: `min(0.04, attractionCount * 0.015)`
     - Cold-start featured boost: `+0.10` if `is_cold_start && dest.featured`
  4. **Sort & Output:** Descending by `score`, ascending tie-break on `destinationId`; returns `isColdStart`, `filteredOutCount`, `recommendations[]` (`destinationId`, `score`, `budgetComparisonStatus`, `reasons[]`), and `algorithm`.
- **Complexity:** Time $O(N \cdot K + N \log N)$ where $N$ = published destinations, $K$ = tags/categories per destination; Space $O(N)$.
- **Edge Cases, Limitations & Verified Divergences:**
  - Exchange rates are static planning estimates (`isApproximateReferenceRate: true`), not live FX rates.
  - Page slicing (`limit * page`) happens post-ranking in Express without total count metadata.
  - **Python vs Express JS fallback divergences:** Express `fallbackScoreDestinations` boosts `featured` even outside cold-start (`+0.1`), uses `history_affinity = 0.15` instead of `0.09`, omits `metadata_completeness`, and clamps `Math.max(0, score - 0.25)` mid-loop before adding attraction bonuses.

### 2.2 Content-Based Destination Cosine Similarity
- **Source Files:** `intelligence/app/similarity.py` (`find_similar_destinations`, `"cosine_metadata_similarity_v2"`), `recommendation.service.js` (`fallbackSimilarDestinations`, `"express_similarity_fallback_v2"`).
- **Input & Feature Representation:** Vocabulary $V$ built dynamically over `[source] + candidates` with 8 weighted prefixed facets in `_vectorize`: `cat:<C>` (`2.0`), `type:<T>` (`1.5`), `act:<A>` (`1.4`), `country:<C>` (`1.0`), `season:<S>` (`1.0`), `climate:<CL>` (`1.0`), `budget:<B>` (`0.85`), `lang:<L>` (`0.75`).
- **Mathematical Computation:** Uses `sklearn.metrics.pairwise.cosine_similarity(source_vec, cand_matrix)`:
  $$\operatorname{sim}(\mathbf{u}, \mathbf{v}) = \frac{\sum_{i=1}^{V} u_i v_i}{\|\mathbf{u}\|_2 \,\|\mathbf{v}\|_2}$$
  Filters $\operatorname{sim} > 0$, constructs human-readable overlap `reasons[]`, rounds to 4 decimals, sorts by `(-similarityScore, destinationId)`.
- **Complexity:** Time $O(M \cdot V + M \log M)$ ($M$ candidates, vocabulary size $V$); Space $O(M \cdot V)$.
- **Limitations & Divergence:** Climate uses exact lowercase full-string equality (`climate:${climate.lower()}`), which rarely collides across verbose prose climate descriptions; Express fallback computes an unnormalized bounded weighted sum ignoring `climate`, `bestTimeToVisit`, and `languages`.

### 2.3 Multi-Stop Route Optimization (Nearest-Neighbor + 2-Opt)
- **Source Files:** `intelligence/app/routing_optimizer.py` (`optimize_route`, `"nearest_neighbor_2opt_v1"`), `backend/src/modules/routing/routing.provider.js`, `routing.service.js` (`optimizeMultiStopRoute`).
- **Haversine Formula (`haversine_km`):** With $R = 6371.0\text{ km}$:
  $$d = 2R \operatorname{atan2}\!\left(\sqrt{\sin^2\frac{\Delta\phi}{2} + \cos\phi_1\cos\phi_2\sin^2\frac{\Delta\lambda}{2}},\; \sqrt{1 - a}\right)$$
- **Pipeline:** Uses OSRM `/table/v1` pairwise distance matrix if `ROUTING_PROVIDER_MODE=osrm` succeeds; otherwise computes $n \times n$ symmetric Haversine distance matrix (`usedStraightLineApproximation = True`). Pins `lockedIndices` plus index `0` (`fixedStart`) and/or `n-1` (`fixedEnd`), builds open-path greedy nearest-neighbor initial tour, and iterates `while improved` checking segment reversals (`cand[i:j+1] = reversed`) or endpoint swaps across fixed constraints whenever `cand_dist + 1e-6 < best_dist`.
- **Complexity:** $O(n^2)$ matrix construction & NN initialization + $O(I \cdot n^3)$ 2-opt local search passes (capped in Express at `max 25` stops; always returns `requiresConfirmation: true`).
- **Divergence & Limitations:** JS fallback runs nearest-neighbor only without 2-opt refinement; heuristic open-path solver does not account for traffic or time windows; default `mock_routing_adapter` uses straight-line speeds (`DRIVING: 55 km/h`, `WALKING: 4.8 km/h`, `CYCLING: 15 km/h`).

### 2.4 Day Itinerary Scheduling Optimizer
- **Source Files:** `intelligence/app/itinerary_optimizer.py` (`optimize_itinerary_day`), `routing.service.js` (`optimizeItinerary`, `applyItineraryOptimization`).
- **Algorithm:** Pins activities with `status === 'COMPLETED'` or `locked === True` at original indices. Splits remaining movable items into `timed` (sorted chronologically by `HH:mm` `startTime`) and `untimed` (coordinate-bearing items ordered by greedy Haversine nearest-neighbor starting from `with_coords[0]`, followed by unmapped untimed items).
- **Complexity:** $O(m \log m + u^2)$ time, $O(n)$ space.
- **Divergence & Limitations:** JS fallback omits the coordinate nearest-neighbor step on untimed activities; untimed heuristic anchors on `with_coords[0]` rather than the last timed stop's location.

---

## 3. AI Travel Copilot & RAG Architecture (`backend/src/modules/ai/`)

### 3.1 Provider Adapter & Orchestration Layer
- **Adapters (`ai.provider.js`, `providers/*.js`):**
  - `openai` / `openai_compatible` (`openai.provider.js`): Calls `/chat/completions`, parses tool calls (`tool_choice: 'auto'`), supports SSE delta streaming (`onChunk`), aborts on `AI_TIMEOUT_MS` (`504 AI_PROVIDER_TIMEOUT`), surfaces HTTP `429` cleanly.
  - `gemini` (`gemini.provider.js`): Calls Google Generative Language `:generateContent` with `systemInstruction` and `functionDeclarations`; parses `functionCall` parts; non-streaming upstream (`onChunk` emits accumulated final text). *(Security note: passes `apiKey` in query `?key=...`.)*
  - `mock` (`mock.provider.js`): Deterministic multi-turn planner/synthesizer exercising real DB queries, Python scoring, RAG retrieval, tool allowlists, comparison logic, honest unavailable-location responses, and confirmation proposals without external credentials.
  - `unconfigured`: Explicit `CONFIGURATION_REQUIRED` (`503 AI_PROVIDER_NOT_CONFIGURED`) when `AI_PROVIDER=unconfigured` or `AI_API_KEY` is missing.
- **Orchestrator (`ai.orchestrator.js` -> `runCopilotTurn`):**
  1. Verifies provider readiness and conversation ownership (`conv.userId === user.id`).
  2. Persists user message (`AIMessage`), scans for injection (`scanForPromptInjection`), builds bounded context (`buildTurnContext`: up to 8 recent messages + active trip summary if authorized + preferences). *(Bug found: `ai.context.service.js:47-51` reads non-existent `maxBudgetPerDay`, `currency`, `preferredClimates` on `TravelPreference` instead of `preferredBudget.*` / `preferredClimate`.)*
  3. Retrieves up to `5` eligible RAG chunks (`retrieveKnowledgeChunks`), wraps RAG/user/tool inputs in `<untrusted_data source="...">`.
  4. Loops up to `AI_MAX_TOOL_CALLS_PER_TURN` (`6` steps): prevents duplicate `name:args` calls (`seenSignatures`), runs `executeRegisteredToolCall`, extracts `structuredBlocks` & `sources` (`extractAttributionAndBlock`), compacts tool outputs for LLM via `serializeToolResultForLlm(payload, maxChars = 12000)` (stripping media blobs & internal notes without breaking JSON), persists assistant `AIMessage`, updates `AIConversation.tokenUsage`, and streams SSE events (`status`, `tool_call`, `tool_result`, `chunk`, `action_proposal`, `sources`, `done`).

### 3.2 RAG Pipeline: Ingestion, Synchronization & Retrieval (`ai.retrieval.service.js`, `ai.knowledgeChunk.model.js`)
- **Chunking & Embedding:** Strips HTML/whitespace (`cleanAndChunkText`, `chunkSize = 550`, `overlap = 90`), computes `sha256` `chunkHash`, and generates a **256-dimensional** L2-normalized MD5 signed feature-hash vector (`computeDeterministicEmbedding`, `hashed_ngram_v1`: whole tokens weighted `1.0`, sliding character trigrams weighted `0.35` for tokens len `>=4`). Stored with compound unique `{ documentId, chunkIndex }` and text index.
- **Knowledge Coverage (6 Collections + 2 Static Policy Docs):**
  - `buildDestinationDocument`, `buildAttractionDocument`, `buildActivityDocument`, `buildGuideDocument`, `buildBudgetDocument`, `buildSampleItineraryDocument`, plus `doc_platform_overview` & `doc_platform_policies`.
- **Lifecycle Synchronization & Stale Pruning:**
  - `syncDefaultKnowledgeBase()` (`syncAllTravelKnowledge`) indexes all published `Destination`, active `Activity`, and published child `Attraction`/`TravelGuide`/`DestinationBudget`/`SampleItinerary` belonging to published destinations, deleting any stale `dest_*`, `attr_*`, `act_*`, `guide_*`, `budget_*`, `itin_*` chunks no longer eligible.
  - Real-time hooks invoke `syncDestinationAndChildrenKnowledge`, `syncTravelKnowledgeRecord`, or `syncActivityKnowledge` on create/update/publish/reject/archive/delete in `destination.service.js`, `travelData.service.js`, and at the end of `seedTravelData.js`.
- **Retrieval & Live Eligibility Enforcement (`retrieveKnowledgeChunks`):**
  - Checks `2-min` `retrievalCache`; auto-syncs if collection is empty; loads up to `2000` scoped candidates (`accessScope`); computes vector dot product (`minScore = 0.2`); falls back to keyword hit ratio (`hits / words.length`) if vector matching returns 0 eligible results; verifies **live MongoDB status** on parent `Destination` (`PUBLISHED`) and entities (`PUBLISHED` / `isActive: true`) via `filterChunksByLiveEligibility` before deduplicating by `chunkHash`.

### 3.3 Complete Inventory of Registered AI Tools (35 Total) `[VERIFIED: CODE]`

| # | Tool Name | Category | Req. Confirm | `sourceType` | Service / Data Source |
| --- | --- | --- | --- | --- | --- |
| 1 | `searchDestinations` | `READ` | `false` | `WANDERWISE_INTERNAL` | `listPublicTravelDestinations` / `listPublicDestinations` |
| 2 | `getDestinationDetails` | `READ` | `false` | `WANDERWISE_INTERNAL` | `retrieveDestinationInformation` |
| 3 | `getDestinationAttractions` | `READ` | `false` | `WANDERWISE_INTERNAL` | `resolvePublishedDestinationRef` + `listPublicAttractions` |
| 4 | `listDestinationAttractions` | `READ` | `false` | `WANDERWISE_INTERNAL` | `resolvePublishedDestinationRef` + `listPublicAttractions` |
| 5 | `listDestinationActivities` | `READ` | `false` | `WANDERWISE_INTERNAL` | `listPublicActivities` (scoped to destination tags when given) |
| 6 | `listDestinationGuides` | `READ` | `false` | `WANDERWISE_INTERNAL` | `resolvePublishedDestinationRef` + `listDestinationGuides` |
| 7 | `listDestinationBudgets` | `READ` | `false` | `WANDERWISE_INTERNAL` | `listDestinationBudgets` + `currency.js` normalization (`isEstimate: true`) |
| 8 | `listDestinationSampleItineraries` | `READ` | `false` | `WANDERWISE_INTERNAL` | `resolvePublishedDestinationRef` + `listDestinationSampleItineraries` |
| 9 | `recommendDestinations` | `READ` | `false` | `ALGORITHMIC_ESTIMATE` | `recommendDestinations` (`scoring.py` / fallback) |
| 10 | `findSimilarDestinations` | `READ` | `false` | `ALGORITHMIC_ESTIMATE` | `findSimilarDestinations` (`similarity.py` / fallback) |
| 11 | `getSavedDestinations` | `READ` | `false` | `WANDERWISE_INTERNAL` | `listSavedDestinations` (`user.id`) |
| 12 | `saveDestination` | `WRITE` | **`true`** | `WANDERWISE_INTERNAL` | `saveDestinationForUser` |
| 13 | `removeSavedDestination` | `WRITE` | **`true`** | `WANDERWISE_INTERNAL` | `removeSavedDestinationForUser` |
| 14 | `getUserTrips` | `READ` | `false` | `WANDERWISE_INTERNAL` | `listMyTrips` (`user.id`) |
| 15 | `getTripDetails` | `READ` | `false` | `WANDERWISE_INTERNAL` | `getTripDetails` (`OWNER/EDITOR/VIEWER`) |
| 16 | `createTrip` *(has arg mapping bug)* | `WRITE` | **`true`** | `WANDERWISE_INTERNAL` | `createTrip` |
| 17 | `updateTrip` *(preAuthorize allows EDITOR; service requires OWNER)* | `WRITE` | **`true`** | `WANDERWISE_INTERNAL` | `updateTrip` |
| 18 | `duplicateTrip` | `WRITE` | **`true`** | `WANDERWISE_INTERNAL` | `duplicateTrip` |
| 19 | `getItinerary` | `READ` | `false` | `WANDERWISE_INTERNAL` | `getItinerary` |
| 20 | `validateItinerary` | `READ` | `false` | `WANDERWISE_INTERNAL` | `validateItinerary` |
| 21 | `optimizeItinerary` | `READ` | `false` | `ALGORITHMIC_ESTIMATE` | `optimizeItinerary` |
| 22 | `applyItineraryOptimization` | `WRITE` | **`true`** | `WANDERWISE_INTERNAL` | `applyItineraryOptimization` |
| 23 | `addItineraryActivity` *(has `category` vs `activityType` bug)* | `WRITE` | **`true`** | `WANDERWISE_INTERNAL` | `addActivity` |
| 24 | `updateItineraryActivity` | `WRITE` | **`true`** | `WANDERWISE_INTERNAL` | `updateActivity` |
| 25 | `removeItineraryActivity` | `WRITE` | **`true`** | `WANDERWISE_INTERNAL` | `deleteActivity` |
| 26 | `calculateRoute` | `READ` | `false` | `ALGORITHMIC_ESTIMATE` | `routingService.calculateRoute` |
| 27 | `calculateRouteMatrix` | `READ` | `false` | `ALGORITHMIC_ESTIMATE` | `routingService.calculateRouteMatrix` |
| 28 | `optimizeMultiStopRoute` | `READ` | `false` | `ALGORITHMIC_ESTIMATE` | `routingService.optimizeMultiStopRoute` |
| 29 | `getRouteFeasibility` | `READ` | `false` | `ALGORITHMIC_ESTIMATE` | `routingService.validateTripFeasibility` |
| 30 | `getTripBudget` | `READ` | `false` | `WANDERWISE_INTERNAL` | `getAuthoritativeBudget` |
| 31 | `getTripExpenses` | `READ` | `false` | `WANDERWISE_INTERNAL` | `listExpenses` |
| 32 | `analyzeTripSpending` | `READ` | `false` | `WANDERWISE_INTERNAL` | `getFinancialSummary` |
| 33 | `getWeatherForecast` | `READ` | `false` | `EXTERNAL_API` | `getWeatherForecastFromProvider` (Open-Meteo / mock) |
| 34 | `searchAccommodationListings` | `READ` | `false` | `WANDERWISE_INTERNAL` | `listPublicListings` |
| 35 | `searchTravelInformation` | `READ` | `false` | `RAG_KNOWLEDGE` | `retrieveKnowledgeChunks` |

- **What Copilot Cannot Do:** Query MongoDB arbitrarily; access unpublished/rejected/archived records or private `verificationNotes`; access other users' private trips, expenses, or conversations (`loadTripWithAccess`); execute payments, process bookings directly (marketplace requests require customer marketplace flows); or mutate any persisted user data without explicit confirmation of a hash-bound `AIActionProposal` (`26` read-only tools, `9` confirmation-gated write tools).
