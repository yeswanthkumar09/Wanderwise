# Changelog

All notable changes to the Wanderwise project are documented in this file.

## [0.10.0] - 2026-12-04 — Phase 8: Travel Knowledge, Recommendation & AI Copilot Integration

### Added & Changed
- **Travel Knowledge RAG Pipeline (`ai.knowledgeChunk.model.js`, `ai.retrieval.service.js`, `seedTravelData.js`):**
  - Integrated `Destination` (corrected `detailedDescription`/`climateInfo`), `Attraction`, `Activity`, `TravelGuide`, `DestinationBudget` (`isEstimate: true`), and `SampleItinerary` into RAG ingestion, chunk metadata (`entityType`, `entityId`, `verificationStatus`, `isEstimate`), stale-chunk pruning, live publication verification, and automatic cache/index synchronization on admin edits/moderation/archive/deletion (`destination.service.js`, `travelData.service.js`).
- **Currency Normalization & Recommendation Integration (`utils/currency.js`, `recommendation.service.js`, `intelligence/app/scoring.py`, `similarity.py`):**
  - Added `normalizeCurrencyAmount` / `normalizeBudgetRange` backed by configurable `CURRENCY_EXCHANGE_RATES_JSON` and documented approximate reference rates, explicitly disclosing when conversion rates are unavailable rather than comparing mismatched currencies numerically.
  - Integrated `activityTags`, `budgetLevel`, published attractions, indicative budgets, and sample itinerary durations/styles into Express fallback and Python scoring/similarity (`weighted_knowledge_scoring_v2`, `cosine_metadata_similarity_v2`), plus query filters `activityTag`, `budgetLevel`, and `currency`.
- **AI Tools, Grounding & Frontend Cards (`ai.tool.registry.js`, `ai.tool.executor.js`, `ai.orchestrator.js`, `mock.provider.js`, `AiCopilotPage.jsx`):**
  - Added read-only tools `listDestinationAttractions`, `listDestinationActivities`, `listDestinationGuides`, `listDestinationBudgets`, and `listDestinationSampleItineraries`, enriched `recommendDestinations`/`searchDestinations`, added `activityCards`, `guideCards`, `destinationBudgetCards`, and `sampleItineraryCards` structured blocks, displayed `Verified`/`Planning Estimate` badges, and added honest unavailable-data disclosure.
- **Verification & Tests:**
  - Added `backend/tests/integration/phase8KnowledgeAi.test.js`, extended `intelligence/tests/test_intelligence.py` and `frontend/src/test/phase7.test.jsx`.

## [0.9.0] - 2026-12-03 — India-First Travel Knowledge Platform & Provider Package System

### Added
- **Travel Knowledge Module (`backend/src/modules/travelData/`):**
  - Added `Activity`, `Attraction`, `TravelGuide`, `DestinationBudget`, and `SampleItinerary` models with shared `sourceMetadata` provenance, public read-only `/api/v1/travel-data/*` endpoints, admin `/api/v1/admin/travel-data/*` governance routes, and idempotent `seedTravelData.js` (33 Indian destinations, 11 activities, 10 attractions, 4 guides, 5 budgets, 3 sample itineraries).
- **Provider Travel Packages (`MarketplaceListing`, `BookingRequest`):**
  - Extended `MarketplaceListing` with `packageDetails` (`FIXED_DEPARTURE` & `FLEXIBLE` types, day-wise itinerary, departure schedules, flexible-date policy, accommodation/transportation, pricingDetails).
  - Added `POST /api/v1/customer/booking-requests/:id/create-trip` for explicit customer trip creation from `ACCEPTED` package requests.
- **Frontend UI & Tests:**
  - Added `AdminTravelKnowledgePage` (`/admin/content`), `TravelPackageSection` (`SellerListingFormPage`), package comparison modal (`MarketplacePage`), package itinerary & departure selector (`ListingDetailPage`), destination travel knowledge panels (`DestinationDetailPage`), and `packages.test.js` / `travelData.test.js` / `travelKnowledgeAndPackages.test.jsx`.

## [0.8.0] - 2026-11-26 — Phase 7: Advanced AI Travel Copilot & Intelligent Agent System

### Added
- **AI Module & Provider Adapters (`backend/src/modules/ai/`):**
  - Added `AIConversation`, `AIMessage`, `AIActionProposal`, `AIToolExecution`, and `AIKnowledgeChunk` models with configurable `openai`, `openai_compatible`, `gemini`, `mock`, and `CONFIGURATION_REQUIRED` provider states, plus `weather.provider.js` (Open-Meteo + mock).
  - Implemented RAG ingestion/chunking/vector-cosine + keyword-fallback retrieval, `ai.guardrails.service.js`, 28 registered read/write tools reusing Phases 2–6, hash-bound confirmation workflow, SSE streaming, and `ai.evaluation.js`.
- **Frontend Copilot (`frontend/src/features/ai/`):**
  - Added `AiCopilotPage` (`/customer/copilot`, `/customer/ai-copilot`), `ai.api.js`, structured UI cards, source provenance, confirmation controls, and `TripDetailPage` contextual link.
- **Testing & E2E:**
  - Added `backend/tests/integration/ai.test.js`, `frontend/src/test/phase7.test.jsx`, and `e2e/phase7.spec.js`.

## [0.7.0] - 2026-11-26 — Phase 6: Recommendation & Route Intelligence Engine

### Added
- **Python Intelligence Service (`intelligence/`):**
  - Built `intelligence/app/server.py`, `scoring.py`, `similarity.py` (scikit-learn `cosine_similarity`), `routing_optimizer.py` (nearest-neighbor + 2-opt), and `itinerary_optimizer.py` with `X-Internal-Service-Token` authentication.
- **Express Recommendations & Routing Backend (`backend/src/modules/recommendations/`, `routing/`, `intelligence/`):**
  - Added `TravelPreference` and `RecommendationFeedback` models, `intelligence.client.js` with `express_fallback` resilience, TTL caches, `routing.provider.js` (OSRM + `mock_routing_adapter`), trip feasibility analysis, and Phase 7 service contracts.
- **Frontend Intelligence UI (`frontend/src/features/recommendations/`, `routing/`):**
  - Added personalized & cold-start picks, `TravelPreferencesModal`, feedback controls, Similar Destinations, `TripRoutePlannerPage`, `RouteMap`, and `Optimize Day` preview/confirm flow in `ItineraryBuilderPage`.
- **Testing & E2E:**
  - Added `intelligence/tests/test_intelligence.py`, `backend/tests/integration/intelligence.test.js`, `frontend/src/test/phase6.test.jsx`, and `e2e/phase6.spec.js`.

## [0.6.0] - 2026-11-26 — Phase 5: Expense Management & Budget Intelligence Engine

### Added
- **Expense, Settlement & Budget Backend (`backend/src/modules/expenses/`):**
  - `Expense`, `Settlement`, and `TripBudget` models with integer minor-unit precision (`expense.math.js`), `EQUAL`/`EXACT`/`PERCENTAGE` split calculation, per-currency debt simplification, and authoritative budget synchronization with `Trip.budget`.
  - Deterministic `evaluateBudgetIntelligence` rules, private receipt uploads with JPEG/PNG/WebP magic-byte verification (`media.service.js`), CSV export, `AuditLog` entries, and `Notification` alerts.
- **Frontend Financial Workspace (`frontend/src/features/expenses/`):**
  - `TripExpensesPage`, `ExpenseFormModal` (live split preview), `ExpenseDetailModal`, `BudgetManagementPanel`, `GroupBalancesPanel`, and `FinancialReportPanel` (Recharts + CSV export).
- **Testing & E2E:**
  - Added `backend/tests/unit/expenseMath.test.js`, `backend/tests/integration/expenses.test.js`, `frontend/src/test/phase5.test.jsx`, and `e2e/phase5.spec.js`.

## [0.5.0] - 2026-11-26 — Phase 4: Trip Planning & Itinerary Engine

### Added
- **Trips, Itinerary Days & Activities (`backend/src/modules/trips/`):**
  - `Trip`, `ItineraryDay`, `ItineraryActivity` (with `status`: `PENDING | COMPLETED | SKIPPED` and `priority`: `LOW | MEDIUM | HIGH`), `TripInvitation`, and `TripComment` models.
  - Trip duplication (`POST /api/v1/trips/:tripId/duplicate`), activity duplication (`POST /api/v1/trips/:tripId/itinerary/activities/:activityId/duplicate`), activity completion status (`PATCH /api/v1/trips/:tripId/itinerary/activities/:activityId/status`) with derived `progress`, and deterministic itinerary validation (`POST /api/v1/trips/:tripId/validate-itinerary`).
  - Automatic destination coordinate mapping (`latitude`/`longitude`) when adding published destinations to an itinerary.
- **Frontend Trip Workspace (`frontend/src/features/trips/`):**
  - `TripDashboardPage`, `TripCreateWizardPage`, `TripDetailPage`, `ItineraryBuilderPage` (Morning/Afternoon/Evening timeline slots, Prev/Next day navigation, activity completion & duplication, derived progress bar), lazy-loaded Leaflet `ItineraryMap` with numbered markers, and `PlanningValidationPanel`.
  - Fixed `Select.jsx` to support `<option>` children alongside `options` prop.
- **Testing & E2E:**
  - Extended `backend/tests/integration/trips.test.js` (4 tests), `frontend/src/test/phase4.test.jsx` (5 tests), and `e2e/phase4.spec.js` (desktop + mobile).

## [0.4.0] - 2026-11-26 — Phase 3: Seller Portal & Marketplace Workflows

### Added
- **Seller Portal & Private Compliance (`backend/src/modules/sellers/`):**
  - `SellerProfile` model, business profile onboarding, private verification document upload (`PDF/JPEG/PNG/WebP`, 5 MB max) via private Cloudinary `authenticated` or mock namespace, signed/authorized document access checks, verification status/history summary, and real-data seller dashboard & analytics (`getSellerAnalytics`).
- **Marketplace Listings, Inquiries & Non-Binding Booking Requests (`backend/src/modules/marketplace/`):**
  - `MarketplaceListing` across 7 categories with `ESTIMATED | FIXED` pricing labels, text & compound indexes, moderation lifecycle (`DRAFT -> PENDING_REVIEW -> PUBLISHED | REJECTED -> SUSPENDED -> ARCHIVED`), and automatic re-moderation on material edits.
  - Public discovery (`GET /api/v1/marketplace/listings`, `:slug`, `/sellers/:sellerId`) restricted to `PUBLISHED` listings from `ACTIVE` + `VERIFIED` sellers.
  - Customer `Inquiry` (`OPEN -> RESPONDED -> CLOSED`) and non-binding `BookingRequest` (`PENDING -> ACCEPTED | REJECTED | CANCELLED`, zero payment or final reservation semantics) workflows.
- **Notifications & Admin Marketplace Governance (`backend/src/modules/notifications/`, `backend/src/modules/admin/`):**
  - Deduplicated in-app `Notification` records (`dedupeKey` unique sparse index) + transactional email delivery (`buildMarketplaceNotificationEmail`).
  - Admin listing moderation endpoints (`approve`, `reject`, `suspend`, `reinstate`, `archive`), private seller verification document inspection, and `runWithOptionalTransaction` support for replica-set vs standalone deployments.
- **Frontend Feature Modules & Tests (`frontend/src/features/`):**
  - Seller portal pages (`SellerDashboardPage`, `SellerProfileOnboardingPage`, `SellerListingsPage`, `SellerListingFormPage`, `SellerBookingRequestsPage`, `SellerInquiriesPage`, Recharts `SellerAnalyticsPage`).
  - Customer & public marketplace pages (`MarketplacePage`, `ListingDetailPage`, `PublicSellerProfilePage`, `CustomerInquiriesPage`, `CustomerBookingRequestsPage`, `NotificationsPage`) and Admin moderation/seller directory (`AdminListingModerationPage`, `AdminSellersPage`).
  - Added backend `marketplace.test.js`, frontend `phase3.test.jsx`, and Playwright desktop/mobile E2E suite `e2e/phase3.spec.js`.

## [0.3.0] - 2026-11-26 — Phase 2: Destination Management, Discovery & Admin Governance

### Added
- **Destinations & Saved Destinations (`backend/src/modules/destinations/`):**
  - `Destination` schema with geographic `GeoJSON Point` + `2dsphere` index, text index, provenance classifications, and status lifecycle (`DRAFT`, `PENDING_REVIEW`, `PUBLISHED`, `REJECTED`, `ARCHIVED`).
  - `SavedDestination` schema with unique `(userId, destinationId)` index and strict customer ownership enforcement.
  - Public discovery (`GET /api/v1/destinations`, `GET /api/v1/destinations/:slug`) and customer save endpoints.
- **Cloudinary & Mock Media Adapter (`backend/src/services/media.service.js`, `MediaAsset`):**
  - Multer v2 validated uploads (`JPEG/PNG/WebP`, 5 MB max), server-controlled folder, Cloudinary SDK integration + documented mock adapter, and unused media deletion.
- **Admin Governance & Immutable Audit Logs (`backend/src/modules/admin/`, `backend/src/modules/audit/`):**
  - Immutable `AuditLog` model with sanitized metadata and `requestId` correlation.
  - Admin endpoints for overview counts, destination lifecycle, user suspension/reactivation (with sole-admin protection), seller verification approval/rejection + history, and audit log querying.
- **Frontend Feature Modules & Interactive Map (`frontend/src/features/`):**
  - Reusable Leaflet `DestinationMap`, `DestinationCard`, `DiscoverPage`, `DestinationDetailPage`, `SaveDestinationButton`, `SavedDestinationsPage`.
  - Admin Governance pages (`AdminOverviewPage`, `AdminDestinationsPage`, `AdminDestinationFormPage`, `AdminDestinationReviewPage`, `AdminSellerVerificationPage`, `AdminUsersPage`, `AdminAuditLogsPage`, `ConfirmationModal`).
- **Testing & E2E:**
  - Added backend `destinations.test.js` and `admin.test.js`, frontend `phase2.test.jsx`, and Playwright desktop/mobile E2E suite (`e2e/phase2.spec.js`).

## [0.2.0] - 2026-11-25 — Phase 1: Backend Foundation, Authentication & RBAC
- Express modular monolith, Mongoose user/session/token models, Argon2id + JWT + refresh rotation, email service, RBAC middleware, ESLint, and frontend auth flows.

## [0.1.0] - 2026-11-25 — Phase 0: Project Foundation & UI/UX Blueprint
- Documentation suite, design tokens, shared UI primitives, and 5 role-isolated layouts.
