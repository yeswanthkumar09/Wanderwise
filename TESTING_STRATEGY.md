# Wanderwise — Testing Strategy

## 1. Testing Pyramid

| Layer | Tooling | Scope |
| --- | --- | --- |
| **Backend Unit & Integration** | Vitest + Supertest + `MongoMemoryServer` | Env config, email delivery, health/CORS, auth/sessions/recovery, RBAC, destination CRUD/search/lifecycle, India-first travel knowledge (`travelData.test.js`: attractions, guides, budgets, itineraries, activities, seed idempotency), saved destinations, media adapter, seller onboarding, private verification doc access control, marketplace listings & packages (`packages.test.js`: fixed/flexible validation, departure/advance-notice enforcement, accepted-booking-to-trip conversion), moderation, inquiries, booking requests, notifications, immutable audit logs, trips/expenses/routing/AI (`phase8KnowledgeAi.test.js`: 6-collection RAG sync & moderation pruning, multi-tool grounding, currency normalization & unavailable-rate disclosure) |
| **Python Intelligence Unit Tests** | `pytest` (`intelligence/tests/`) | Multi-factor scoring, cold-start behavior, currency normalization & unavailable-rate disclosure, activity/attraction/itinerary signals, cosine similarity, route & itinerary optimization |
| **Frontend Component & Integration** | Vitest + React Testing Library + `jsdom` | Design tokens, theme persistence, UI primitives, role layouts, auth flows, single-flight refresh, Landing & Dashboard UI realism (`uiRealism.test.jsx`), Discover & Saved Destinations, Travel Knowledge panels, Marketplace browsing/filtering/comparison (`travelKnowledgeAndPackages.test.jsx`), Listing details + fixed/flexible booking request forms, Seller portal, Admin moderation & Travel Knowledge management, Notifications, Phases 4–8 workspaces (`phase7.test.jsx` including `activityCards`, `guideCards`, `destinationBudgetCards`, `sampleItineraryCards`, and verification badges) |
| **End-to-End & Live Browser Verification** | Playwright (`chrome`/`msedge`, Desktop `1280x800` & Mobile `390x844`) | `e2e/phase2.spec.js`–`phase7.spec.js` (isolated `MongoMemoryServer`) plus live full-stack Playwright E2E scripts verifying public routes, session refresh/CSRF/logout, Travel Knowledge `/discover/:slug` & `/admin/content`, and Fixed/Flexible Package E2E across Seller, Admin & Customer sessions |

## 2. Test Isolation
- Backend integration tests and Playwright E2E run against ephemeral isolated `MongoMemoryServer` instances (`wanderwise_test` and `wanderwise_e2e`)—never touching development or production MongoDB databases or real external credentials.
