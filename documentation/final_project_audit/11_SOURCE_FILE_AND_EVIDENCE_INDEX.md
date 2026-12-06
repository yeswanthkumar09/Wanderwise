# 11 — Traceable Source File & Verification Evidence Index

Every path and artifact listed below was verified directly on disk in the frozen post-Phase 8 repository (`[VERIFIED: CODE]`).

---

## 1. Repository Root, Configuration & Project Documentation Files

| Category | Exact Verified Files |
| --- | --- |
| **Monorepo & Tooling Config** | `package.json`, `playwright.config.js`, `.gitignore`, `backend/package.json`, `backend/eslint.config.js`, `backend/vitest.config.js`, `backend/.env.example`, `frontend/package.json`, `frontend/eslint.config.js`, `frontend/vite.config.js`, `frontend/tailwind.config.js`, `frontend/postcss.config.js`, `frontend/index.html`, `intelligence/requirements.txt` |
| **Pre-Existing Repository Docs** (`[HISTORICAL: DOCS]`) | `README.md` *(stale: Phase 3)*, `backend/README.md` *(stale: Phase 1)*, `intelligence/README.md` *(stale)*, `CHANGELOG.md`, `PROJECT_STATUS.md`, `IMPLEMENTATION_ROADMAP.md`, `PRODUCT_BLUEPRINT.md`, `PAGE_AND_NAVIGATION_BLUEPRINT.md`, `UI_UX_DESIGN_SYSTEM.md`, `SYSTEM_ARCHITECTURE.md`, `API_ARCHITECTURE.md`, `DATABASE_ARCHITECTURE.md`, `DEVELOPMENT_GUIDELINES.md`, `SECURITY_GUIDELINES.md`, `TESTING_STRATEGY.md` |
| **Final Audit Deliverables** (`documentation/final_project_audit/`) | `01_PROJECT_OVERVIEW_AND_STACK.md`, `02_FULLSTACK_IMPLEMENTATION.md`, `03_DATA_SCIENCE_AND_AI_IMPLEMENTATION.md`, `04_CYBERSECURITY_IMPLEMENTATION.md`, `05_SYSTEM_ARCHITECTURE.md`, `06_DATABASE_AND_API_REFERENCE.md`, `07_PHASE_WISE_IMPLEMENTATION_HISTORY.md`, `08_TESTING_AND_VERIFICATION_REPORT.md`, `09_CURRENT_STATUS_AND_LIMITATIONS.md`, `10_FUTURE_ROADMAP.md`, `11_SOURCE_FILE_AND_EVIDENCE_INDEX.md`, `MASTER_PROJECT_AUDIT.md` |

---

## 2. Backend Source Tree (`backend/src/` — 142 Files)

- **Core Bootstrap, Config, DB, Docs, Middleware, Services & Utils (19 files):**
  - `backend/src/app.js`, `backend/src/server.js`, `backend/src/config/env.js`, `backend/src/database/connection.js`, `backend/src/docs/openapi.js`
  - `backend/src/middleware/auth.middleware.js`, `csrf.middleware.js`, `error.middleware.js`, `rateLimit.middleware.js`, `validate.middleware.js`
  - `backend/src/services/email.service.js`, `email.templates.js`, `media.service.js`, `media.validation.js`
  - `backend/src/utils/AppError.js`, `asyncHandler.js`, `crypto.js`, `currency.js`, `logger.js`
- **Operational & Verification Scripts (`backend/src/scripts/` — 5 files):**
  - `acquireCuratedMedia.js`, `auditImages.js`, `backfillDestinationSearchTokens.js`, `benchmarkDestinationSearch.js`, `seedFixtureDestinations.js`
- **Auth & Users (`backend/src/modules/auth/` — 7; `users/` — 5):**
  - `auth/auth.controller.js`, `auth.routes.js`, `auth.service.js`, `auth.validation.js`, `passwordResetToken.model.js`, `refreshSession.model.js`, `verificationChallenge.model.js`
  - `users/user.controller.js`, `user.model.js`, `user.routes.js`, `user.service.js`, `user.validation.js`
- **Destinations & Media Assets (`backend/src/modules/destinations/` — 9):**
  - `destination.controller.js`, `destination.model.js`, `destination.routes.js`, `destination.search.js`, `destination.service.js`, `destination.validation.js`, `mediaAsset.model.js`, `mediaItem.schema.js`, `savedDestination.model.js`
- **India-First Travel Knowledge (`backend/src/modules/travelData/` — 20 files incl. seed & colocated test):**
  - `models/`: `activity.model.js`, `attraction.model.js`, `destinationBudget.model.js`, `provenance.schema.js`, `sampleItinerary.model.js`, `travelGuide.model.js`
  - `seed/`: `activities/activities.data.js`, `attractions/indiaAttractions.data.js`, `budgets/indiaBudgets.data.js`, `destinations/indiaDestinations.data.js`, `guides/indiaGuides.data.js`, `itineraries/indiaItineraries.data.js`, `media/curatedMediaManifest.json`, `seedTravelData.js`
  - Core module & tests: `travelData.controller.js`, `travelData.repository.js`, `travelData.routes.js`, `travelData.service.js`, `travelData.validation.js`, `tests/travelData.test.js`
- **Admin, Audit & Notifications (`admin/` — 4; `audit/` — 2; `notifications/` — 4):**
  - `admin/admin.controller.js`, `admin.routes.js`, `admin.service.js`, `admin.validation.js`
  - `audit/audit.service.js`, `auditLog.model.js`
  - `notifications/notification.controller.js`, `notification.model.js`, `notification.routes.js`, `notification.service.js`
- **Sellers & Marketplace (`sellers/` — 5; `marketplace/` — 7):**
  - `sellers/seller.controller.js`, `seller.routes.js`, `seller.service.js`, `seller.validation.js`, `sellerProfile.model.js`
  - `marketplace/bookingRequest.model.js`, `inquiry.model.js`, `marketplace.controller.js`, `marketplace.routes.js`, `marketplace.service.js`, `marketplace.validation.js`, `marketplaceListing.model.js`
- **Trips & Expenses (`trips/` — 12; `expenses/` — 9):**
  - `trips/collaboration.service.js`, `itinerary.service.js`, `itineraryActivity.model.js`, `itineraryDay.model.js`, `trip.controller.js`, `trip.helpers.js`, `trip.model.js`, `trip.routes.js`, `trip.service.js`, `trip.validation.js`, `tripComment.model.js`, `tripInvitation.model.js`
  - `expenses/budgetIntelligence.service.js`, `expense.controller.js`, `expense.math.js`, `expense.model.js`, `expense.routes.js`, `expense.service.js`, `expense.validation.js`, `settlement.model.js`, `tripBudget.model.js`
- **Intelligence, Recommendations & Routing (`intelligence/` — 1; `recommendations/` — 7; `routing/` — 5):**
  - `intelligence/intelligence.client.js`
  - `recommendations/recommendation.cache.js`, `recommendation.controller.js`, `recommendation.routes.js`, `recommendation.service.js`, `recommendation.validation.js`, `recommendationFeedback.model.js`, `travelPreference.model.js`
  - `routing/routing.controller.js`, `routing.provider.js`, `routing.routes.js`, `routing.service.js`, `routing.validation.js`
- **AI Travel Copilot & RAG (`ai/` — 21 files):**
  - `ai.actionProposal.model.js`, `ai.context.service.js`, `ai.controller.js`, `ai.conversation.model.js`, `ai.evaluation.js`, `ai.guardrails.service.js`, `ai.knowledgeChunk.model.js`, `ai.message.model.js`, `ai.orchestrator.js`, `ai.provider.js`, `ai.retrieval.service.js`, `ai.routes.js`, `ai.service.js`, `ai.tool.executor.js`, `ai.tool.registry.js`, `ai.toolExecution.model.js`, `ai.validation.js`
  - `providers/`: `gemini.provider.js`, `mock.provider.js`, `openai.provider.js`, `weather.provider.js`

---

## 3. Python Intelligence & E2E Directories (`intelligence/` & `e2e/`)

- **Python Intelligence (`intelligence/` — 9 files total, 7 `.py`):**
  - `intelligence/app/__init__.py`, `itinerary_optimizer.py`, `routing_optimizer.py`, `scoring.py`, `server.py`, `similarity.py`
  - `intelligence/tests/test_intelligence.py`, `intelligence/README.md`, `intelligence/requirements.txt`
- **Playwright E2E (`e2e/` — 7 files):**
  - `e2e/globalSetup.mjs`, `e2e/phase2.spec.js`, `e2e/phase3.spec.js`, `e2e/phase4.spec.js`, `e2e/phase5.spec.js`, `e2e/phase6.spec.js`, `e2e/phase7.spec.js`
- **Backend Vitest Tree (`backend/tests/` — 19 files):**
  - Helpers (2): `helpers/e2eServer.mjs`, `helpers/testDb.js`
  - Unit (4): `unit/destinationSearch.test.js`, `email.test.js`, `env.test.js`, `expenseMath.test.js`
  - Integration (13 + 1 colocated `travelData.test.js` = 14): `integration/admin.test.js`, `ai.test.js`, `auth.test.js`, `destinations.test.js`, `expenses.test.js`, `imageGovernance.test.js`, `infrastructure.test.js`, `intelligence.test.js`, `marketplace.test.js`, `packages.test.js`, `phase8KnowledgeAi.test.js`, `rbac.test.js`, `trips.test.js`

---

## 4. Frontend Source Tree (`frontend/src/` — 123 Files)

- **Core App, Styles, Stores, Services & Utils (13 files):**
  - `frontend/src/main.jsx`, `App.jsx`, `index.css`, `styles/tokens.css`, `styles/tokens.js`, `config/navigation.js`
  - `services/apiClient.js`, `stores/useAuthStore.js`, `stores/useLayoutStore.js`, `stores/useThemeStore.js`
  - `utils/cn.js`, `utils/coordinates.js`, `utils/leafletMap.js` *(13 files)*
- **Layouts, Auth & Navigation (`layouts/` — 6; `components/auth/` — 1; `components/navigation/` — 4):**
  - `layouts/index.js`, `AdminLayout.jsx`, `AuthenticationLayout.jsx`, `CustomerLayout.jsx`, `PublicLayout.jsx`, `SellerLayout.jsx`
  - `components/auth/ProtectedRoute.jsx`
  - `components/navigation/PublicFooter.jsx`, `PublicHeader.jsx`, `SidebarNav.jsx`, `TopBar.jsx`
- **Shared UI Primitives (`components/ui/` — 14):**
  - `index.js`, `Badge.jsx`, `BrandMark.jsx`, `Button.jsx`, `Card.jsx`, `Input.jsx`, `MediaManager.jsx`, `Modal.jsx`, `Select.jsx`, `Skeleton.jsx`, `StateFeedback.jsx`, `Textarea.jsx`, `ThemeToggle.jsx`, `TravelImage.jsx`
- **Auth & Foundation Pages (`pages/auth/` — 6; `pages/foundation/` — 5):**
  - `pages/auth/AccountSettingsPage.jsx`, `ForgotPasswordPage.jsx`, `LoginPage.jsx`, `RegisterPage.jsx`, `ResetPasswordPage.jsx`, `VerifyEmailPage.jsx`
  - `pages/foundation/AboutPage.jsx`, `ContactPage.jsx`, `DesignSystemPage.jsx`, `LandingPage.jsx`, `WorkspaceShellPage.jsx`
- **Feature Modules (`features/` — 62 files):**
  - `admin/` (12): `admin.api.js`, `AdminTravelKnowledgePage.jsx`, `ConfirmationModal.jsx`, `audit-logs/AdminAuditLogsPage.jsx`, `destinations/AdminDestinationFormPage.jsx`, `destinations/AdminDestinationReviewPage.jsx`, `destinations/AdminDestinationsPage.jsx`, `moderation/AdminListingModerationPage.jsx`, `overview/AdminOverviewPage.jsx`, `sellers/AdminSellerVerificationPage.jsx`, `sellers/AdminSellersPage.jsx`, `users/AdminUsersPage.jsx`
  - `ai/` (2): `ai.api.js`, `AiCopilotPage.jsx`
  - `dashboard/` (1): `CustomerDashboardPage.jsx`
  - `destinations/` (5): `destinations.api.js`, `DestinationCard.jsx`, `DestinationDetailPage.jsx`, `DestinationMap.jsx`, `DiscoverPage.jsx`
  - `expenses/` (7): `expenses.api.js`, `BudgetManagementPanel.jsx`, `ExpenseDetailModal.jsx`, `ExpenseFormModal.jsx`, `FinancialReportPanel.jsx`, `GroupBalancesPanel.jsx`, `TripExpensesPage.jsx`
  - `marketplace/` (7): `marketplace.api.js`, `marketplace.utils.js`, `CustomerBookingRequestsPage.jsx`, `CustomerInquiriesPage.jsx`, `ListingDetailPage.jsx`, `MarketplacePage.jsx`, `PublicSellerProfilePage.jsx`
  - `notifications/` (2): `notifications.api.js`, `NotificationsPage.jsx`
  - `recommendations/` (2): `recommendations.api.js`, `TravelPreferencesModal.jsx`
  - `routing/` (3): `routing.api.js`, `RouteMap.jsx`, `TripRoutePlannerPage.jsx`
  - `saved-destinations/` (3): `savedDestinations.api.js`, `SaveDestinationButton.jsx`, `SavedDestinationsPage.jsx`
  - `seller/` (9): `seller.api.js`, `SellerAnalyticsPage.jsx`, `SellerBookingRequestsPage.jsx`, `SellerDashboardPage.jsx`, `SellerInquiriesPage.jsx`, `SellerListingFormPage.jsx`, `SellerListingsPage.jsx`, `SellerProfileOnboardingPage.jsx`, `TravelPackageSection.jsx`
  - `travelData/` (1): `travelData.api.js`
  - `trips/` (8): `trips.api.js`, `AddToTripModal.jsx`, `ItineraryBuilderPage.jsx`, `ItineraryMap.jsx`, `PlanningValidationPanel.jsx`, `TripCreateWizardPage.jsx`, `TripDashboardPage.jsx`, `TripDetailPage.jsx`
- **Frontend Tests (`frontend/src/test/` — 12 files: 11 specs + `setup.js`):**
  - `setup.js`, `auth.test.jsx`, `foundation.test.jsx`, `phase2.test.jsx`, `phase3.test.jsx`, `phase4.test.jsx`, `phase5.test.jsx`, `phase6.test.jsx`, `phase7.test.jsx`, `travelKnowledgeAndPackages.test.jsx`, `uiRealism.test.jsx`, `visualMediaAndModeration.test.jsx`

---

## 5. Evidence Traceability Register

| Evidence Tag | Meaning | Primary Audit Verification Basis |
| --- | --- | --- |
| `[VERIFIED: CODE]` | Directly read in repository source files | `app.js`, `env.js`, 33 Mongoose schemas, 15 Express routers (`200` API/Docs endpoints + `/media/public/*`), 35 AI tools, 45 React pages / 69 `<Route>` definitions, `intelligence/app/*.py`, `e2e/*.spec.js`. |
| `[VERIFIED: TEST]` | Directly executed cleanly during frozen audit | `pytest intelligence/tests` (`6/6`), `npm --prefix backend run lint` (`0`), `npm --prefix frontend run lint` (`0`), `npm --prefix backend test` (`18 files / 72 passed`), `npm --prefix frontend test -- --no-file-parallelism` (`11 files / 50 passed`), `npm --prefix frontend run build` (`11.54s`), `npm run test:e2e` (`6 passed, 8 failed, 0 skipped`). |
| `[VERIFIED: LIVE]` | Executed read-only against running local DB/stack | MongoDB `wanderwise_dev` collection counts (`33` collections, `35` destinations, `78` assets, `123` chunks, `102` audit logs); live Python `:8000` + Express `:5000` + Vite `:5173` Phase 8 Copilot 6-prompt + responsive browser verification. |
| `[HISTORICAL: DOCS]` | Reported by prior docs; cannot independently timestamp via VCS | `CHANGELOG.md` (`v0.3.0`–`v0.10.0`), `PROJECT_STATUS.md`, `IMPLEMENTATION_ROADMAP.md` (git commit history empty). |
| `[INFERRED: ARCH]` | Engineering deduction from architecture/dependencies | E.g., Redis requirement before multi-instance horizontal scaling, impact of linear 2000-chunk scan beyond Phase 8 scale. |
| `[PROPOSED]` | Recommended future enhancement (not currently implemented) | All items listed in [10_FUTURE_ROADMAP.md](file:///c:/Users/Yeswanth_Agathamudi/Desktop/capstone/documentation/final_project_audit/10_FUTURE_ROADMAP.md). |
