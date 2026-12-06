# Wanderwise — System Architecture

## 1. Architectural Strategy

Wanderwise runs as a **three-tier modular architecture**:
1. **Frontend Client (`frontend/`):** React 19 + Vite SPA organized into feature modules (`features/destinations`, `features/saved-destinations`, `features/admin/*`) over shared UI primitives and role-isolated layouts.
2. **Backend API Modular Monolith (`backend/`):** Node.js + Express REST API (`/api/v1`) with strict route -> controller -> service -> model separation, Zod validation, Argon2id/JWT auth, RBAC, Multer + Cloudinary/mock media management, and immutable audit logging.
3. **Python Intelligence Service (`intelligence/` — Planned Phases 6–7):** Dedicated ML/LLM service invoked only by Express.

---

## 2. Implemented Phase 2 Modules & Boundaries

### Destinations (`backend/src/modules/destinations/`)
- **Data Ownership:** `Destination`, `SavedDestination`, `MediaAsset`.
- **Public Boundary:** `/api/v1/destinations` and `/api/v1/destinations/:slug` query strictly `{ status: 'PUBLISHED' }` so `DRAFT`, `PENDING_REVIEW`, `REJECTED`, and `ARCHIVED` records never leak.
- **Search Strategy & Limitations:** Uses MongoDB indexed queries + escaped case-insensitive regex matching across `name`, `cityLocality`, `stateProvince`, `country`, `categories`, and `shortDescription`, paired with a MongoDB text index and `2dsphere` geospatial index. *Limitation:* Regex substring search does not perform linguistic stemming or typo tolerance; once catalog size scales beyond thousands of records, full `$text` scoring or Atlas Search can replace regex matching without changing API contracts.

### Media Service (`backend/src/services/media.service.js`)
- Validates `multipart/form-data` images in memory (`image/jpeg`, `image/png`, `image/webp`, max `5 MB`) using Multer v2.
- Uploads to Cloudinary (`wanderwise/destinations`) when `CLOUDINARY_MODE=cloudinary` and credentials are configured, or falls back to an explicit `mock` media adapter recording `provider: 'mock'` in `MediaAsset`.
- `resolveVerifiedMedia()` enforces that destination `coverImage` and `gallery` `publicId`s exist in server-owned `MediaAsset` records, preventing arbitrary client-supplied Cloudinary IDs.

### Administration & Audit Logging (`backend/src/modules/admin/`, `backend/src/modules/audit/`)
- All `/api/v1/admin/*` endpoints require `authenticate` + `authorizeRoles('ADMIN')`.
- `AuditLog` records every destination lifecycle transition, media upload/deletion, seller profile/document action, listing moderation decision, booking/inquiry response, seller approval/rejection, and user status update with sanitized metadata and `requestId`. Pre-hooks prevent modification or deletion via Mongoose APIs.
- Destination deletion prefers `ARCHIVED` whenever a record was previously published or referenced by `SavedDestination`.

---

## 3. Implemented Phase 3 Modules & Boundaries

### Sellers (`backend/src/modules/sellers/`)
- Manages `SellerProfile`, private verification document uploads (`PDF`, `JPEG`, `PNG`, `WebP`, max 5 MB) stored in private Cloudinary (`authenticated`) or private mock namespaces (`wanderwise/private-seller-docs/<userId>`), seller dashboard summary, service listing CRUD/submission, inquiry replies, booking request accept/reject decisions, and real-data listing analytics (`getSellerAnalytics`).
- Onboarding endpoints (`/seller/profile`, `/seller/verification-documents*`, `/seller/verification-status`, `/seller/dashboard`) are accessible to authenticated `SELLER` accounts prior to approval; all operational endpoints pass `requireVerifiedSeller`.

### Marketplace (`backend/src/modules/marketplace/`)
- Owns `MarketplaceListing`, `Inquiry`, and `BookingRequest`.
- Public discovery filters strictly on `{ status: 'PUBLISHED' }` joined against `ACTIVE` + `VERIFIED` sellers.
- Listing moderation lives under `/api/v1/admin/listings*` with explicit valid state transitions (`DRAFT`, `PENDING_REVIEW`, `PUBLISHED`, `REJECTED`, `SUSPENDED`, `ARCHIVED`) and automatic re-review when material listing fields change on a `PUBLISHED` listing.

### Notifications & Email Deduplication (`backend/src/modules/notifications/`, `backend/src/services/email.service.js`)
- `createNotification()` generates in-app `Notification` documents keyed by an optional sparse unique `dedupeKey` (guarding against duplicate alerts/emails on retries or concurrent triggers) and dispatches `buildMarketplaceNotificationEmail` via `sendMarketplaceEmail`.

### Transaction Handling (`backend/src/database/connection.js`)
- `runWithOptionalTransaction(work)` detects replica-set / `mongos` topologies (`hello.setName` / `hello.msg === 'isdbgrid'`) to wrap dual-model updates (such as synchronizing `User.sellerApplicationStatus` and `SellerProfile.verificationStatus`) in an ACID MongoDB session transaction, while cleanly falling back to sequential writes on standalone `mongod` and local `MongoMemoryServer` test instances where MongoDB transactions are unsupported.

---

## 4. Travel Knowledge Platform & Provider Package Extensions
- **Travel Knowledge Module (`backend/src/modules/travelData/`):** Maintains MongoDB-native destinations (extended `Destination` collection), `Activity`, `Attraction`, `TravelGuide`, `DestinationBudget`, and `SampleItinerary` records with normalized `destinationId` references and shared `sourceMetadata` provenance (`CURATED | PROVIDER | EXTERNAL`, `UNVERIFIED | VERIFIED | NEEDS_REVIEW`). Public reads filter strictly on `PUBLISHED` and exclude internal `verificationNotes` and `rejectionReason`.
- **India-First Seed Pipeline (`seed/seedTravelData.js`):** Idempotent CLI and programmable seed runner using `$setOnInsert` / existence checks so administrator edits are never overwritten and seeded records default to `UNVERIFIED` until manually verified.
- **Travel Packages on `MarketplaceListing`:** Extends `TRAVEL_PACKAGES` listings with `packageDetails` (`FIXED_DEPARTURE` with listed schedules vs `FLEXIBLE` with advance-notice policy). Search queries use summary projections omitting day-wise `itinerary` and `gallery` arrays to keep list payloads bounded.
- **Unified Knowledge, Recommendation & AI Grounding Architecture (Phase 8):**
  - `ai.retrieval.service.js` synchronizes all 6 verified travel collections (`Destination`, `Attraction`, `Activity`, `TravelGuide`, `DestinationBudget`, `SampleItinerary`) into `AIKnowledgeChunk`, automatically prunes/invalidates chunks and recommendation caches on admin create/update/publish/reject/archive/delete (`destination.service.js`, `travelData.service.js`), and enforces live `PUBLISHED` / active parent-destination checks at retrieval time.
  - `backend/src/utils/currency.js` and `intelligence/app/scoring.py` normalize cross-currency planning budgets (`USD`, `INR`, etc.) via configurable reference rates (`CURRENCY_EXCHANGE_RATES_JSON`) with explicit unavailable-rate disclosure instead of silent raw numeric comparisons.
  - `ai.tool.registry.js`, `ai.tool.executor.js`, and `ai.orchestrator.js` expose structured read-only Travel Knowledge tools (`listDestinationAttractions`, `listDestinationActivities`, `listDestinationGuides`, `listDestinationBudgets`, `listDestinationSampleItineraries`) with source provenance (`verificationStatus`, `isEstimate`) rendered in `AiCopilotPage.jsx`.
