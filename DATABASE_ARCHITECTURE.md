# Wanderwise — Database Architecture

## 1. Database Engine

MongoDB via Mongoose ODM (`strictQuery: true`).

---

## 2. Implemented Collections (Phases 1–2)

### Phase 1 Collections
- **`users`**: `name`, `email`, `normalizedEmail` (unique), `passwordHash` (`select: false`), `role` (`CUSTOMER | SELLER | ADMIN`), `status` (`ACTIVE | SUSPENDED | DISABLED`), `sellerApplicationStatus` (`NONE | PENDING_VERIFICATION | VERIFIED | REJECTED`), `sellerRejectionReason`, `sellerVerificationHistory[]`, `emailVerified`, `emailVerifiedAt`, `passwordChangedAt`, `lastPasswordResetAt`, `lastLoginAt`, `preferences`.
- **`emailverificationchallenges`**, **`passwordresettokens`**, **`refreshsessions`**: Hashed one-time codes/tokens/sessions with TTL `expiresAt` indexes.

### Phase 2 Collections
- **`destinations`** (`backend/src/modules/destinations/destination.model.js`):
  - *Basic:* `name`, `slug` (`unique`), `shortDescription`, `detailedDescription`, `country`, `countryCode`, `stateProvince`, `cityLocality`, `destinationType`, `categories[]`, `activityTags[]`, `budgetLevel`, `languages[]`, `bestTimeToVisit[]`, `timeZone`.
  - *Geographic:* `latitude`, `longitude`, `regionDescription`, `location` (`GeoJSON Point` synced only when valid coordinates exist).
  - *Travel Context:* `indicativeBudget` (`minPerDay`, `maxPerDay`, `currency`, `isEstimate: true`, `basisNote`), `typicalDurationDays`, `knownAttractions[]`, `travelTips[]`, `accessibilityInfo`, `climateInfo`.
  - *Media:* `coverImage`, `gallery[]` (`publicId`, `url`, `altText`, `order`).
  - *Governance & Provenance:* `status` (`DRAFT | PENDING_REVIEW | PUBLISHED | REJECTED | ARCHIVED`), `rejectionReason`, `featured`, `provenance` (`classification`, `sourceName`, `sourceUrl`, `notes`, `lastReviewedAt`), `createdBy`, `updatedBy`, `publishedBy`, `publishedAt`.
  - *Indexes:* `{ slug: 1 }` unique; `{ status: 1, featured: -1, publishedAt: -1 }`; `{ status: 1, country: 1, stateProvince: 1 }`; `{ status: 1, categories: 1, destinationType: 1 }`; `{ location: '2dsphere' }` sparse; text index on searchable fields.
- **`saveddestinations`** (`backend/src/modules/destinations/savedDestination.model.js`):
  - `userId`, `destinationId`, `createdAt`. Compound unique index `{ userId: 1, destinationId: 1 }` prevents duplicate saves.
- **`mediaassets`** (`backend/src/modules/destinations/mediaAsset.model.js`):
  - `publicId` (unique), `url`, `folder`, `mimeType`, `bytes`, `provider` (`cloudinary | mock`), `uploadedBy`, `createdAt`.
- **`auditlogs`** (`backend/src/modules/audit/auditLog.model.js`):
  - `actorId`, `actorRole`, `action`, `entityType`, `entityId`, `changedFields[]`, `metadata`, `requestId`, `createdAt` (all immutable; pre-hooks reject `update*` and `delete*` operations).

### Phase 3 Collections
- **`sellerprofiles`** (`backend/src/modules/sellers/sellerProfile.model.js`):
  - Unique `userId` ref, business identity (`businessName`, `businessDescription`, `businessType`), contact details (`contactEmail`, `contactPhone`, `website`, `businessAddress`), location (`country`, `state`, `city`), `verificationStatus` (`UNSUBMITTED | PENDING_VERIFICATION | VERIFIED | REJECTED`), private `submittedDocuments[]` (`documentType`, `publicId`, `originalFilename`, `mimeType`, `bytes`, `provider`, `notes`, `uploadedAt`), brand `logo`/`coverImage`, `serviceCategories[]`, `supportedRegions[]`, `languages[]`, and auto-computed `profileCompleted`.
- **`marketplacelistings`** (`backend/src/modules/marketplace/marketplaceListing.model.js`):
  - `sellerId`, `sellerProfileId`, `title`, `slug` (unique), `shortDescription`, `detailedDescription`, `category` (7 enum values including `TRAVEL_PACKAGES`), `serviceLocation`, optional `destinationId`, `serviceDuration`, `groupCapacity`, `includedServices[]`, `excludedServices[]`, `requirements[]`, `importantInformation`, `cancellationInformation`, `pricing` (`amount`, `currency`, `unit`, `pricingType: ESTIMATED | FIXED`), `coverImage`, `gallery[]`, structured `packageDetails` (`packageType: FIXED_DEPARTURE | FLEXIBLE`, `durationDays`, `durationNights`, `travelStyle`, `activityCategories[]`, `itinerary[]`, `departureSchedules[]`, `flexibleDatePolicy`, `accommodationDetails`, `transportationDetails`, `groupSize`, `pricingDetails`), `status` (`DRAFT | PENDING_REVIEW | PUBLISHED | REJECTED | SUSPENDED | ARCHIVED`), `moderationReason`, `reviewHistory[]`, `viewCount`. Text, package-type/duration/departure-date, and compound status/seller/destination/price indexes.
- **`inquiries`** (`backend/src/modules/marketplace/inquiry.model.js`):
  - `listingId`, `customerId`, `sellerId`, `subject`, `message`, `status` (`OPEN | RESPONDED | CLOSED`), `sellerResponse`, `respondedAt`, `closedAt`, `closedBy`.
- **`bookingrequests`** (`backend/src/modules/marketplace/bookingRequest.model.js`):
  - `listingId`, `customerId`, `sellerId`, `requestedDate`, `requestedEndDate`, `packageType`, `departureScheduleId`, `departureLabel`, `requestedGroupSize`, `customerMessage`, `priceSnapshot`, `currency`, `status` (`PENDING | ACCEPTED | REJECTED | CANCELLED`), `sellerResponse`, `rejectionReason`, `respondedAt`, `cancelledAt`.
- **`notifications`** (`backend/src/modules/notifications/notification.model.js`):
  - `userId`, `type` (11 marketplace/verification notification enums), `title`, `message`, `entityType`, `entityId`, `linkRoute`, `readAt`, `emailSent`, sparse unique `dedupeKey` index.
- **`mediaassets`**: Extended with `visibility` (`PUBLIC | PRIVATE`) and `uploadedBy` owner verification.

---

## 3. Implemented Collections (Phases 4–8 & India-First Travel Knowledge)
- **Phases 4–5 (`trips`, `itinerarydays`, `itineraryactivities`, `tripinvitations`, `tripcomments`, `expenses`, `settlements`, `tripbudgets`):** Customer trips, collaborative role-based itineraries, minor-unit expense splits, settlements, and budget governance.
- **Phase 6 (`travelpreferences`, `recommendationfeedbacks`):** Preference calibration and explicit recommendation feedback.
- **Phases 7–8 (`aiconversations`, `aimessages`, `aiactionproposals`, `aitoolexecutions`, `aiknowledgechunks`):** Copilot sessions, hash-bound confirmation proposals, tool logs, `aimessages.sources` (`verificationStatus`, `isEstimate`, `lastVerifiedAt`), and RAG vector chunks across `PLATFORM_DOC`, `DESTINATION_GUIDE`, `ATTRACTION`, `ACTIVITY`, `TRAVEL_GUIDE`, `DESTINATION_BUDGET`, `SAMPLE_ITINERARY`, `TRAVEL_TIP`, `POLICY`, `FAQ`, and `EXTERNAL_VERIFIED` with `entityType`, `entityId`, `verificationStatus`, `isEstimate`, and `lastVerifiedAt` provenance metadata.
- **India-First Travel Knowledge (`backend/src/modules/travelData/models/`):**
  - `activities`: Controlled taxonomy (`key` unique, `name`, `description`, `category`, `isActive`).
  - `attractions`: Destination-linked points of interest (`destinationId`, `slug` unique, controlled `category`, `activityTags[]`, `coordinates`, `visitorPreparationTips[]`, `sourceMetadata`, `publicationStatus`).
  - `travelguides`: Destination guidance (`destinationId`, `slug` unique, `category`, `content`, tips/safety/accessibility/seasonal fields, `lastVerifiedAt`, `sourceMetadata`, `publicationStatus`).
  - `destinationbudgets`: Multi-tier planning estimates (`destinationId`, `currency`, `budgetLevel`, itemized estimates, `dailyTotalEstimate`, `isEstimate: true`, `sourceMetadata`, `publicationStatus`).
  - `sampleitineraries`: Suggested day-by-day destination plans (`destinationId`, `slug` unique, `durationDays`, `durationNights`, `days[]`, `sourceMetadata`, `publicationStatus`).
