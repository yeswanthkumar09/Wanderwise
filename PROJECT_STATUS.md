# Wanderwise — Project Status

**Current Milestone:** Phase 8 — Travel Knowledge, Recommendation & AI Copilot Integration  
**Last Updated:** 2026-12-04

---

## 1. Completed Phases

### Phase 0 — Project Foundation & UI/UX Blueprint
- Design tokens (`tokens.css`, `tokens.js`), Light/Dark/System persistence, Manrope & DM Serif Display typography, shared UI primitives, and 5 isolated layouts.

### Phase 1 — Backend Foundation, Authentication & RBAC
- Express modular monolith, Zod env & request validation, MongoDB/Mongoose connection, Pino redacted logging, Swagger/OpenAPI (`/api/docs`), `/api/v1/health`, Argon2id + JWT + HttpOnly refresh rotation + reuse detection, CSRF protection, email service, server-side RBAC, and frontend auth flows.

### Phase 2 — Destination Management, Discovery & Admin Governance
- **Destination Data & Lifecycle (`backend/src/modules/destinations/`):**
  - `Destination` schema with basic, geographic (`GeoJSON Point` + `2dsphere` index), indicative travel metadata, Cloudinary/mock media refs, status lifecycle (`DRAFT`, `PENDING_REVIEW`, `PUBLISHED`, `REJECTED`, `ARCHIVED`), and data-quality provenance classification (`VERIFIED`, `ADMIN_ENTERED`, `EXTERNALLY_SOURCED`, `ESTIMATED`, `TEST_FIXTURE`).
  - Public discovery (`GET /api/v1/destinations`, `GET /api/v1/destinations/:slug`) strictly restricted to `PUBLISHED` records, supporting search, pagination, filtering, sorting, and optional geospatial radius queries.
- **Saved Destinations (`SavedDestination`):**
  - Customer endpoints (`GET /saved`, `POST /:destinationId/save`, `DELETE /:destinationId/save`, `GET /:destinationId/saved-status`) with unique index duplicate prevention and strict ownership isolation.
- **Media Management (`backend/src/services/media.service.js`, `MediaAsset`):**
  - Server-validated Multer v2 uploads (`image/jpeg`, `image/png`, `image/webp`, max 5 MB), Cloudinary upload/destroy integration + documented mock adapter when credentials are absent, and server-side `MediaAsset` verification preventing untrusted `publicId` injection.
- **Admin Governance & Audit Logs (`backend/src/modules/admin/`, `backend/src/modules/audit/`):**
  - Immutable `AuditLog` model (pre-hooks blocking updates/deletes, sanitized metadata, `requestId` correlation).
  - Admin endpoints for overview counts, destination CRUD/publish/reject/archive/delete-or-archive, user directory & status governance (protecting last active admin), seller verification queue + history, and filtered audit logs.
- **Frontend Feature Modules (`frontend/src/features/`):**
  - `destinations/` (`DiscoverPage`, `DestinationDetailPage`, `DestinationCard`, reusable Leaflet `DestinationMap`).
  - `saved-destinations/` (`SaveDestinationButton`, `SavedDestinationsPage`).
  - `admin/` (`AdminOverviewPage`, `AdminDestinationsPage`, `AdminDestinationFormPage`, `AdminDestinationReviewPage`, `AdminSellerVerificationPage`, `AdminUsersPage`, `AdminAuditLogsPage`, `ConfirmationModal`).
- **Playwright E2E Suite (`e2e/phase2.spec.js`):**
  - End-to-end verification across desktop (`1280x800`) and mobile (`390x844`) viewports against isolated `MongoMemoryServer`.

### Phase 3 — Seller Portal & Marketplace Workflows
- **Seller Onboarding & Profiles (`backend/src/modules/sellers/`):**
  - `SellerProfile` model linked 1-to-1 with seller `User`, business metadata, supported categories/regions/languages, logo/cover image refs, `profileCompleted` status, and private `submittedDocuments` (`PDF/JPEG/PNG/WebP`, max 5 MB) stored in private Cloudinary `authenticated` folders or mock private storage.
  - Pre-verification sellers can manage their profile, inspect verification status/history, view dashboard onboarding status, and upload/delete private verification docs, while listing/reply/booking actions stay locked behind `requireVerifiedSeller`.
- **Marketplace Listings & Moderation (`backend/src/modules/marketplace/`, `backend/src/modules/admin/`):**
  - `MarketplaceListing` schema across 7 categories (`ACCOMMODATION`, `GUIDED_TOURS`, `LOCAL_EXPERIENCES`, `TRANSPORTATION_SERVICES`, `TRAVEL_PACKAGES`, `ADVENTURE_ACTIVITIES`, `OTHER_TRAVEL_SERVICES`), pricing with explicit `ESTIMATED | FIXED` classification, duration/capacity, inclusions/exclusions, cancellation terms, `reviewHistory`, and moderation lifecycle (`DRAFT -> PENDING_REVIEW -> PUBLISHED | REJECTED -> SUSPENDED -> ARCHIVED`). Material edits to `PUBLISHED` listings automatically return the listing to `PENDING_REVIEW`.
  - Public discovery (`GET /api/v1/marketplace/listings`, `GET /api/v1/marketplace/listings/:slug`, `GET /api/v1/marketplace/sellers/:sellerId`) exposes only `PUBLISHED` listings belonging to `ACTIVE` + `VERIFIED` sellers and never leaks private documents or internal moderation notes.
- **Customer Inquiries & Non-Binding Booking Requests:**
  - `Inquiry` lifecycle (`OPEN -> RESPONDED -> CLOSED`) and `BookingRequest` lifecycle (`PENDING -> ACCEPTED | REJECTED | CANCELLED`) with `priceSnapshot`, group size/date validation, and strict seller/customer ownership enforcement.
  - *Explicit Phase 3 Semantic Distinction:* Submitting (`PENDING`) or accepting (`ACCEPTED`) a booking request coordinates provider willingness/availability only—it does NOT process payments, issue tickets, or create a confirmed commercial reservation.
- **Notifications & Real-Data Analytics (`backend/src/modules/notifications/`, `SellerAnalyticsPage.jsx`):**
  - `Notification` model with sparse unique `dedupeKey` index preventing duplicate in-app notifications and duplicate transactional marketplace emails.
  - Recharts visualizations in the Seller Portal (`listingPerformance`, `inquiryStatusBreakdown`, `bookingStatusBreakdown`) derived exclusively from real DB view, inquiry, and booking-request records.
- **Testing & E2E (`marketplace.test.js`, `phase3.test.jsx`, `e2e/phase3.spec.js`):**
  - Verified desktop (`1280x800`) and mobile (`390x844`) Playwright journeys alongside backend Supertest integration and frontend RTL suites.

### Phase 4 — Trip Planning & Itinerary Engine
- **Trip & Itinerary Data Models (`backend/src/modules/trips/`):**
  - `Trip` (`DRAFT`, `PLANNING`, `READY`, `COMPLETED`, `CANCELLED`, `ARCHIVED`), `ItineraryDay` (auto-generated from UTC date range with safe out-of-range activity preservation on date updates), `ItineraryActivity` (`DESTINATION`, `ATTRACTION`, `ACCOMMODATION`, `RESTAURANT`, `GUIDED_TOUR`, `TRANSPORTATION`, `LOCAL_EXPERIENCE`, `CUSTOM`; `status`: `PENDING | COMPLETED | SKIPPED`; `priority`: `LOW | MEDIUM | HIGH`), `TripInvitation`, and `TripComment`.
- **Backend Services & Security (`trip.service.js`, `itinerary.service.js`, `collaboration.service.js`):**
  - Trip CRUD, 5-step wizard support, trip duplication (`POST /api/v1/trips/:tripId/duplicate`), archive/restore/delete, budget summary, activity CRUD/reorder/move/duplicate/status, and deterministic itinerary validation (`POST /api/v1/trips/:tripId/validate-itinerary` checking invalid time ranges, overlaps, >9h days, high density, budget overruns, missing locations, and missing coordinates).
  - Server-side `OWNER`/`EDITOR`/`VIEWER` authorization, IDOR/BOLA protection, immutable `AuditLog` entries, and in-app/email notifications.
- **Frontend Trip Workspace (`frontend/src/features/trips/`):**
  - `TripDashboardPage`, `TripCreateWizardPage`, `TripDetailPage`, `ItineraryBuilderPage` (Morning/Afternoon/Evening timeline slots, activity completion & derived progress, Prev/Next day navigation), lazy-loaded Leaflet `ItineraryMap` with numbered stop markers and graceful missing-coordinates fallback, `PlanningValidationPanel`, and `AddToTripModal`.
- **Testing & E2E (`trips.test.js`, `phase4.test.jsx`, `e2e/phase4.spec.js`):**
  - Verified backend integration (4/4), frontend RTL/Vitest (5/5 in `phase4.test.jsx`), and Playwright desktop (`1280x800`) and mobile (`390x844`) journeys.

### Phase 5 — Expense Management & Budget Intelligence Engine
- **Expenses, Splits, Settlements & Authoritative Budget (`backend/src/modules/expenses/`):**
  - `Expense` (`ACTIVE | VOIDED`, 12 categories, 5 payment methods, integer minor-unit precision `amountMinor` with per-currency decimal handling including 0-decimal `JPY`, `EQUAL | EXACT | PERCENTAGE` split algorithms), `Settlement` (`RECORDED | VOIDED`, manual payment declarations), and `TripBudget` (single authoritative budget synced with `Trip.budget`).
  - Deterministic greedy debt-simplification per currency (`computeBalancesAndSettlements`), deterministic budget intelligence (`evaluateBudgetIntelligence`: utilization thresholds, category overspend, daily spike, upward trend, projection clearly labeled as estimate, unusual expense, currency mismatch), and private receipt uploads (`uploadPrivateExpenseReceipt` with JPEG/PNG/WebP magic-byte verification).
  - Server-side `OWNER`/`EDITOR`/`VIEWER` authorization, IDOR/BOLA protection, immutable `AuditLog` entries, deduplicated `Notification` alerts, and CSV report export.
- **Frontend Financial Workspace (`frontend/src/features/expenses/`):**
  - `TripExpensesPage` (`/customer/trips/:tripId/expenses`), `ExpenseFormModal` (live split preview), `ExpenseDetailModal` (authorized receipt access), `BudgetManagementPanel`, `GroupBalancesPanel` (suggested + manual settlements + voiding), and Recharts `FinancialReportPanel` + CSV export.
- **Testing & E2E (`expenseMath.test.js`, `expenses.test.js`, `phase5.test.jsx`, `e2e/phase5.spec.js`):**
  - Verified unit/integration, frontend RTL/Vitest, and Playwright desktop (`1280x800`) + mobile (`390x844`) journeys.

### Phase 6 — Recommendation & Route Intelligence Engine
- **Python Intelligence Service (`intelligence/`):**
  - `intelligence/app/server.py` (`ThreadingHTTPServer` authenticated via `X-Internal-Service-Token`), `scoring.py` (explainable multi-factor destination scoring, cold-start support, and hard constraints), `similarity.py` (scikit-learn `cosine_similarity`), `routing_optimizer.py` (nearest-neighbor + 2-opt multi-stop route optimization preserving fixed endpoints and locked stops), and `itinerary_optimizer.py` (day schedule optimization preserving `COMPLETED` and locked activities).
- **Express Recommendations & Routing Backend (`backend/src/modules/recommendations/`, `backend/src/modules/routing/`, `backend/src/modules/intelligence/`):**
  - `TravelPreference` and `RecommendationFeedback` models, `intelligence.client.js` (timeout + schema validation + deterministic JS fallback), TTL caching with invalidation, `routing.provider.js` (OSRM + explicit `mock_routing_adapter` with `isStraightLineApproximation: true`, `provider`, `freshness`, and `15-min` cache), travel feasibility intelligence, and Phase 7 readiness contracts (`retrieveDestinationInformation`, `recommendDestinations`, `findSimilarDestinations`, `calculateRoute`, `optimizeMultiStopRoute`, `optimizeItinerary`, `validateTripFeasibility`).
- **Frontend Intelligence UI (`frontend/src/features/recommendations/`, `frontend/src/features/routing/`):**
  - `DiscoverPage` personalized & cold-start picks with explainable reasons, `TravelPreferencesModal`, feedback actions (`Relevant` / `Dismiss`), `DestinationDetailPage` Similar Destinations, `TripRoutePlannerPage` (`/customer/trips/:tripId/route-planner`) with `RouteMap`, multi-stop optimization preview/reject/confirm, feasibility panel, and `ItineraryBuilderPage` `Optimize Day` preview/apply workflow.
- **Testing & E2E (`test_intelligence.py`, `intelligence.test.js`, `phase6.test.jsx`, `e2e/phase6.spec.js`):**
  - Verified Python `pytest` (4/4), backend Vitest suite (50/50), frontend Vitest suite (33/33), production build, and Playwright desktop (`1280x800`) + mobile (`390x844`) journeys.

### Phase 7 — Advanced AI Travel Copilot & Intelligent Agent System
- **AI Backend & Provider Abstraction (`backend/src/modules/ai/`):**
  - Configurable LLM provider adapters (`openai`, `openai_compatible`, `gemini`, `mock`, and explicit `CONFIGURATION_REQUIRED` state when unconfigured) with timeouts, rate-limit handling, and zero secret exposure.
  - Persistent MongoDB models (`AIConversation`, `AIMessage`, `AIActionProposal`, `AIToolExecution`, `AIKnowledgeChunk`), bounded context builder (`ai.context.service.js`), and Open-Meteo weather adapter (`weather.provider.js`).
- **RAG, Guardrails, Tool Registry & Confirmation Safety:**
  - Document ingestion, cleaning, chunking, deterministic hashed n-gram vector embeddings (`256`-dim cosine similarity + keyword fallback), strict isolation (no private trips/expenses in global index), prompt injection scanning, and sensitive data redaction.
  - Registered read/write tools reusing Phase 2–6 services; write tools require explicit hash-bound `AIActionProposal` confirmation (`confirm`/`reject`) with server-side RBAC/IDOR checks, plus authenticated SSE streaming and `ai.evaluation.js`.
- **Frontend AI Copilot (`frontend/src/features/ai/`):**
  - `AiCopilotPage` (`/customer/copilot` and `/customer/ai-copilot`) with conversation sidebar, SSE streaming, tool activity indicators, structured recommendation/itinerary/route/budget/weather cards, source attribution, confirmation cards, and contextual entry from `TripDetailPage`.

### India-First Travel Knowledge Platform & Provider Package System
- **Travel Knowledge Backend (`backend/src/modules/travelData/`):**
  - Extended `Destination` with `countryCode`, `activityTags`, and `budgetLevel` while preserving existing fields, indexes, and search token guards.
  - Added `Activity`, `Attraction`, `TravelGuide`, `DestinationBudget` (`isEstimate: true`), and `SampleItinerary` models with shared `sourceMetadata` provenance (`CURATED | PROVIDER | EXTERNAL`, `UNVERIFIED | VERIFIED | NEEDS_REVIEW`).
  - Exposed public read-only APIs (`/api/v1/travel-data/*`) and admin governance APIs (`/api/v1/admin/travel-data/*`) with Zod validation, pagination, and audit logging.
  - Built idempotent India-first seed pipeline (`backend/src/modules/travelData/seed/seedTravelData.js`) seeding 33 Indian destinations across major regions, 11 controlled activities, 10 attractions, 4 travel guides, 5 indicative budgets, and 3 sample itineraries while preserving admin edits.
- **Provider Travel Packages (`MarketplaceListing.packageDetails`, `BookingRequest`):**
  - Extended `MarketplaceListing` with structured `packageDetails` supporting `FIXED_DEPARTURE` (multiple departure schedules, capacities, min group size) and `FLEXIBLE` (advance notice & policy) packages, day-wise itinerary builder, accommodation/transportation details, inclusions/exclusions, and cancellation policy.
  - Extended `BookingRequest` with `packageType`, `departureScheduleId`, `departureLabel`, `requestedEndDate`, and explicit customer conversion `POST /api/v1/customer/booking-requests/:id/create-trip` (only for `ACCEPTED` requests; does not imply payment or inventory deduction).
- **Frontend & Admin Integration:**
  - Added `AdminTravelKnowledgePage` (`/admin/content`), `TravelPackageSection` in `SellerListingFormPage`, package inspection modal in `AdminListingModerationPage`, package filters + side-by-side comparison in `MarketplacePage`, package details + departure selector in `ListingDetailPage`, knowledge sections in `DestinationDetailPage`, and `Create Personal Trip` action in `CustomerBookingRequestsPage`.

### Phase 8 — Travel Knowledge, Recommendation & AI Copilot Integration
- **Unified Travel Knowledge RAG (`ai.knowledgeChunk.model.js`, `ai.retrieval.service.js`):**
  - Expanded `AIKnowledgeChunk` and `syncDefaultKnowledgeBase` across all 6 travel knowledge collections (`Destination` using corrected `detailedDescription`/`climateInfo`, `Attraction`, active `Activity`, `TravelGuide`, `DestinationBudget`, and `SampleItinerary`) with automatic stale-chunk pruning, moderation/lifecycle hooks (`destination.service.js`, `travelData.service.js`, `seedTravelData.js`), and live DB publication verification excluding draft, rejected, archived, and inactive records.
- **Currency-Aware Recommendation & Python Intelligence (`utils/currency.js`, `recommendation.service.js`, `scoring.py`, `similarity.py`):**
  - Added configurable reference exchange-rate normalization (`CURRENCY_EXCHANGE_RATES_JSON` + documented static table) so cross-currency comparisons (such as `USD` budgets against `INR` destination estimates) never compare mismatching numbers raw, with explicit unavailable-rate disclosure.
  - Integrated `activityTags`, `budgetLevel`, published `Attraction`, `DestinationBudget`, and `SampleItinerary` duration/style signals into Express fallback and Python scoring/similarity while enforcing hard constraints before ranking.
- **Grounded AI Tools & Copilot UI (`ai.tool.registry.js`, `ai.tool.executor.js`, `ai.orchestrator.js`, `mock.provider.js`, `AiCopilotPage.jsx`):**
  - Registered read-only Zod-validated tools `listDestinationAttractions`, `listDestinationActivities`, `listDestinationGuides`, `listDestinationBudgets`, and `listDestinationSampleItineraries`, enriched structured cards (`activityCards`, `guideCards`, `destinationBudgetCards`, `sampleItineraryCards`) and `sources` verification/estimate badges, strengthened grounding prompts and honest missing-data disclosure across all providers, and upgraded `AiCopilotPage.jsx` UI cards.

---

## 2. Planned / Not Yet Implemented

| Area | Status | Planned Phase |
| --- | --- | --- |
| Customer Trips, Day-by-Day Itineraries, Map Workspace & Budget Tracking | Completed | Phase 4–5 |
| Group Travel, Invitations & Polls | Completed (Membership/Invitations) | Phase 4–5 |
| Python Recommendation Engine, Schedule Optimizer & Feasibility Scoring | Completed | Phase 6 |
| AI Travel Copilot (Backend-orchestrated LLM) & Travel Companion Tools | Completed | Phase 7 |
| Travel Knowledge, Recommendation & AI Copilot Integration | Completed | Phase 8 |
| Final Capstone Release Packaging & Production Cutover | Planned | Release |
