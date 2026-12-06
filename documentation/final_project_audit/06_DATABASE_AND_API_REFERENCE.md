# 06 — Database Schemas & Express API Reference Audit

All schemas (`33` collections + `2` embedded sub-schemas) and registered endpoints (`200` total API/Docs endpoints + `/media/public/*` static handler) are **`[VERIFIED: CODE]`** from source files. Live record counts are **`[VERIFIED: LIVE]`** against `mongodb://127.0.0.1:27017/wanderwise_dev`.

---

## 1. Entity Relationship Architecture

```mermaid
erDiagram
  User ||--o{ RefreshSession : "owns (familyId rotation)"
  User ||--o{ EmailVerificationChallenge : "verifies OTP"
  User ||--o{ PasswordResetToken : "resets password"
  User ||--o| SellerProfile : "seller profile (unique userId)"
  User ||--o| TravelPreference : "recommendation prefs (unique userId)"
  User ||--o{ SavedDestination : "bookmarks"
  User ||--o{ Notification : "receives (dedupeKey)"
  User ||--o{ AuditLog : "actorId (immutable)"

  Destination ||--o{ Attraction : "has attractions"
  Destination ||--o{ TravelGuide : "has guides"
  Destination ||--o{ DestinationBudget : "has estimates"
  Destination ||--o{ SampleItinerary : "has itineraries"
  Destination ||--o{ SavedDestination : "saved by customers"
  Destination ||--o{ AIKnowledgeChunk : "indexed in RAG"
  Destination ||--o{ RecommendationFeedback : "rated by users"
  MediaAsset ||..o{ Destination : "coverImage / gallery refs"
  MediaAsset ||..o{ Attraction : "imageAssets refs"

  SellerProfile ||--o{ MarketplaceListing : "publishes listings"
  MarketplaceListing ||--o{ Inquiry : "receives inquiries"
  MarketplaceListing ||--o{ BookingRequest : "receives booking requests"

  Trip ||--o{ ItineraryDay : "contains days (unique dayNumber/date)"
  ItineraryDay ||--o{ ItineraryActivity : "schedules activities"
  Trip ||--o{ TripInvitation : "invites EDITOR/VIEWER"
  Trip ||--o{ TripComment : "threaded discussion"
  Trip ||--o| TripBudget : "authoritative budget (1:1)"
  Trip ||--o{ Expense : "tracks minor-unit expenses"
  Trip ||--o{ Settlement : "records settlements"

  User ||--o{ AIConversation : "owns chat sessions"
  AIConversation ||--o{ AIMessage : "stores messages & sources"
  AIConversation ||--o{ AIActionProposal : "hash-bound write approvals"
  AIConversation ||--o{ AIToolExecution : "logs tool executions"
```

---

## 2. Complete Database Collection Inventory (33 Collections + 2 Sub-Schemas)

| # | Model (`File`) | Mongo Collection | Live Dev Count | Key Fields (`Req` vs `Opt`) & ObjectId Refs | Key Indexes & Guards / Lifecycles |
| --- | --- | --- | ---: | --- | --- |
| 1 | `User` (`users/user.model.js`) | `users` | 3 | **Req:** `name`, `email`, `normalizedEmail`, `passwordHash` (`select:false`), `role`, `status`, `sellerApplicationStatus`, `emailVerified`. **Opt:** `sellerRejectionReason`, `sellerVerificationHistory[].reviewedBy->User`, `passwordChangedAt`, `preferences`. | `normalizedEmail` (unique), `{role,status}`. Roles: `CUSTOMER\|SELLER\|ADMIN`. Status: `ACTIVE\|SUSPENDED\|DISABLED`. Method `toSafeProfile()`. |
| 2 | `RefreshSession` (`auth/refreshSession.model.js`) | `refreshsessions` | 104 | **Req:** `userId->User`, `familyId`, `tokenHash`, `expiresAt`. **Opt:** `revokedAt`, `revokedReason`, `replacedByTokenHash`, `userAgent`, `ipAddress`. | `tokenHash` (unique), `expiresAt` (**TTL** 0s), `{userId,revokedAt}`, `familyId`. Reuse of revoked token revokes whole `familyId`. |
| 3 | `EmailVerificationChallenge` (`auth/verificationChallenge.model.js`) | `emailverificationchallenges` | 0 | **Req:** `userId->User`, `codeHash`, `expiresAt`. **Opt:** `attempts`, `maxAttempts` (5), `usedAt`, `invalidatedAt`. | `expiresAt` (**TTL** 0s), `{userId,createdAt:-1}`. |
| 4 | `PasswordResetToken` (`auth/passwordResetToken.model.js`) | `passwordresettokens` | 0 | **Req:** `userId->User`, `tokenHash`, `expiresAt`. **Opt:** `usedAt`, `invalidatedAt`. | `tokenHash` (unique), `expiresAt` (**TTL** 0s). |
| 5 | `Destination` (`destinations/destination.model.js`) | `destinations` | 35 | **Req:** `name`, `slug`, `shortDescription`, `detailedDescription`, `country`, `destinationType`, `status`, `provenance.classification`, `createdBy->User`. **Opt:** `countryCode`, `stateProvince`, `cityLocality`, `categories[]`, `activityTags[]`, `budgetLevel`, `bestTimeToVisit[]`, `latitude`/`longitude`/`location`, `indicativeBudget`, `typicalDurationDays`, `knownAttractions[]`, `climateInfo`, `coverImage`, `gallery[]`, `searchTokens` (`select:false`), `featured`. | `slug` (unique), `{status,searchTokens}`, `{status,featured,-publishedAt}`, `{status,country,stateProvince}`, `{status,categories,destinationType}`, `location` (`2dsphere` sparse), compound `text`. **`pre('validate')`** builds `location`+`searchTokens`; update pre-hooks & `guardedBulkWrite` forbid silent token tampering. 5-state lifecycle (`DRAFT\|PENDING_REVIEW\|PUBLISHED\|REJECTED\|ARCHIVED`). |
| 6 | `MediaAsset` (`destinations/mediaAsset.model.js`) | `mediaassets` | 78 | **Req:** `publicId`, `url`, `folder`, `mimeType`, `bytes`, `provider`, `visibility`, `sourceType`, `verificationStatus`, `uploadedBy->User`. **Opt:** `altText`, `caption`, `attribution`, `license`, `destinationId->Destination`, `attractionId->Attraction`, `moderationReason`, `verifiedBy->User`. | `publicId` (unique), `{visibility,verificationStatus,sourceType}`, `{destinationId,verificationStatus}`, `{attractionId,verificationStatus}`. Lifecycles: `PUBLIC\|PRIVATE`, `UNVERIFIED\|NEEDS_REVIEW\|VERIFIED\|REJECTED`. |
| 7 | `SavedDestination` (`destinations/savedDestination.model.js`) | `saveddestinations` | 0 | **Req:** `userId->User`, `destinationId->Destination`. | `{userId,destinationId}` (unique), `userId`, `destinationId`. |
| 8 | `Activity` (`travelData/models/activity.model.js`) | `activities` | 11 | **Req:** `key`, `name`, `category` (8 enums). **Opt:** `description`, `isActive` (def `true`), `createdBy/updatedBy->User`. | `key` (unique), `{isActive,category,name}`. |
| 9 | `Attraction` (`travelData/models/attraction.model.js`) | `attractions` | 10 | **Req:** `name`, `slug`, `destinationId->Destination`, `shortDescription`, `description`, `category` (10 enums), `publicationStatus`. **Opt:** `activityTags[]`, `coordinates`, `address`, `imageAssets[]`, `sourceMetadata`, `rejectionReason` (`select:false`). | `slug` (unique), `{destinationId,publicationStatus,category}`, `{publicationStatus,category,activityTags}`. Shares 5-state `KNOWLEDGE_PUBLICATION_STATUSES`. |
| 10 | `DestinationBudget` (`travelData/models/destinationBudget.model.js`) | `destinationbudgets` | 5 | **Req:** `destinationId->Destination`, `currency`, `budgetLevel`, `accommodationEstimate`, `foodEstimate`, `localTransportEstimate`, `dailyTotalEstimate`, `isEstimate` (true), `publicationStatus`. **Opt:** `activitiesEstimate`, `travelerType`, `estimationMethod`, `sourceMetadata`, `lastVerifiedAt`. | `{destinationId,publicationStatus,budgetLevel}`. |
| 11 | `TravelGuide` (`travelData/models/travelGuide.model.js`) | `travelguides` | 4 | **Req:** `destinationId->Destination`, `title`, `slug`, `category` (7 enums), `content`, `publicationStatus`. **Opt:** tips, local travel, safety, accessibility, seasonal fields, `coverImage`, `imageAssets[]`, `sourceMetadata`, `lastVerifiedAt`. | `slug` (unique), `{destinationId,publicationStatus,category}`. |
| 12 | `SampleItinerary` (`travelData/models/sampleItinerary.model.js`) | `sampleitineraries` | 3 | **Req:** `destinationId->Destination`, `title`, `slug`, `description`, `durationDays`, `durationNights`, `publicationStatus`. **Opt:** `travelStyle`, `activityTags[]`, `budgetLevel`, `coverImage`, `days[].attractionIds[]->Attraction`, `sourceMetadata`. | `slug` (unique), `{destinationId,publicationStatus,durationDays}`. |
| — | *Embedded:`mediaItemSchema`, `sourceMetadataSchema`* | *(Embedded)* | — | Shared visual media item sub-doc (`assetId->MediaAsset`, filters `REJECTED`) & knowledge provenance (`verificationNotes` `select:false`). | Stripped on public reads. |
| 13 | `SellerProfile` (`sellers/sellerProfile.model.js`) | `sellerprofiles` | 1 | **Req:** `userId->User`, `verificationStatus`. **Opt:** business info, contact/address, `submittedDocuments[]` (`_id:true`), `logo`, `coverImage`, `serviceCategories[]`, `supportedRegions[]`, `profileCompleted`. | `userId` (unique), `{verificationStatus,-updatedAt}`, `{country,city}`. `pre('save')` auto-computes `profileCompleted`. States: `UNSUBMITTED\|PENDING_VERIFICATION\|VERIFIED\|REJECTED`. |
| 14 | `MarketplaceListing` (`marketplace/marketplaceListing.model.js`) | `marketplacelistings` | 0 | **Req:** `sellerId->User`, `sellerProfileId->SellerProfile`, `title`, `slug`, `shortDescription`, `detailedDescription`, `category` (7 enums), `serviceLocation`, `pricing`, `status`. **Opt:** `destinationId->Destination`, `packageDetails` (`FIXED_DEPARTURE\|FLEXIBLE`, `itinerary[].attractionIds[]`, `departureSchedules[]`, `flexibleDatePolicy`), `coverImage`, `gallery[]`, `reviewHistory[]`, `viewCount`. | `slug` (unique), `{status,category,-publishedAt}`, package-type & departure-date compound indexes, `text` index. Lifecycle: `DRAFT\|PENDING_REVIEW\|PUBLISHED\|REJECTED\|SUSPENDED\|ARCHIVED`. |
| 15 | `Inquiry` (`marketplace/inquiry.model.js`) | `inquiries` | 0 | **Req:** `customerId->User`, `sellerId->User`, `listingId->MarketplaceListing`, `subject`, `message`, `status`. **Opt:** `sellerResponse`, `respondedAt`, `closedAt`, `closedBy->User`. | `{customerId,status,-createdAt}`, `{sellerId,status,-createdAt}`. States: `OPEN->RESPONDED\|CLOSED`. |
| 16 | `BookingRequest` (`marketplace/bookingRequest.model.js`) | `bookingrequests` | 0 | **Req:** `customerId->User`, `sellerId->User`, `listingId->MarketplaceListing`, `requestedDate`, `requestedGroupSize`, `status`. **Opt:** `requestedEndDate`, `packageType`, `departureScheduleId`, `departureLabel`, `priceSnapshot`, `currency`. | `{customerId,listingId,requestedDate,status}` plus customer/seller status indexes. States: `PENDING->ACCEPTED\|REJECTED\|CANCELLED`. |
| 17 | `Notification` (`notifications/notification.model.js`) | `notifications` | 3 | **Req:** `userId->User`, `type` (25 enums), `title`, `message`. **Opt:** `entityType`, `entityId`, `linkRoute`, `dedupeKey`, `emailSent`, `readAt`. | `dedupeKey` (`unique, sparse`), `{userId,readAt,-createdAt}`. |
| 18 | `AuditLog` (`audit/auditLog.model.js`) | `auditlogs` | 102 | **Req (all `immutable`):** `actorId->User`, `actorRole`, `action` (62 enums), `entityType` (16 enums), `entityId`. **Opt (`immutable`):** `changedFields[]`, `metadata`, `requestId`, `createdAt`. | `actorId`, `action`, `entityType`, `entityId`, `{entityType,entityId,-createdAt}`. Pre-hooks throw on any update/delete attempt. |
| 19 | `Trip` (`trips/trip.model.js`) | `trips` | 0 | **Req:** `tripCode`, `title`, `ownerId->User`, `travelerCount`, `visibility`, `status`, `budget.currency`, `members[].userId->User`. **Opt:** `destinationIds[]->Destination`, `destinationSnapshots[]`, `startDate`, `endDate`, `previousStatus`, `budget`, `travelPreferences`, `coverImage`. | `tripCode` (unique), `{ownerId,status,-updatedAt}`, `{'members.userId',status,-updatedAt}`, `text`. Validates single `OWNER` & non-draft date presence (`endDate >= startDate`). States: `DRAFT\|PLANNING\|READY\|COMPLETED\|CANCELLED\|ARCHIVED`. |
| 20 | `ItineraryDay` (`trips/itineraryDay.model.js`) | `itinerarydays` | 0 | **Req:** `tripId->Trip`, `dayNumber`, `date`. **Opt:** `title`, `description`, `notes`. | `{tripId,dayNumber}` (unique), `{tripId,date}` (unique). |
| 21 | `ItineraryActivity` (`trips/itineraryActivity.model.js`) | `itineraryactivities` | 0 | **Req:** `tripId->Trip`, `title`, `activityType` (8), `currency`, `status`, `order`, `createdBy->User`. **Opt:** `dayId->ItineraryDay`, `isUnscheduledOutOfRange`, `startTime`/`endTime`, `coordinates`, `destinationId->Destination`, `attractionId->Attraction`, `listingId->MarketplaceListing`, `sourceSnapshot`. | `{tripId,dayId,order}`, `{tripId,isUnscheduledOutOfRange}`. Status: `PENDING\|COMPLETED\|SKIPPED`. |
| 22 | `TripComment` (`trips/tripComment.model.js`) | `tripcomments` | 0 | **Req:** `tripId->Trip`, `authorId->User`, `body`. **Opt:** `parentCommentId->TripComment`, `isEdited`. | `{tripId,createdAt}`, `{tripId,parentCommentId}`. |
| 23 | `TripInvitation` (`trips/tripInvitation.model.js`) | `tripinvitations` | 0 | **Req:** `tripId->Trip`, `inviterId->User`, `inviteeId->User`, `inviteeEmail`, `role` (`EDITOR\|VIEWER`), `tokenHash`, `status`, `expiresAt`. | `tokenHash` (unique), `{tripId,inviteeId,status}`, `{inviteeId,status,expiresAt}`. States: `PENDING->ACCEPTED\|REJECTED\|REVOKED\|EXPIRED`. |
| 24 | `Expense` (`expenses/expense.model.js`) | `expenses` | 0 | **Req:** `tripId->Trip`, `createdBy/paidBy->User`, `title`, `category` (12), `amountMinor`, `currency`, `expenseDate`, `paymentMethod` (5), `splitType`, `participants[].userId->User`, `status`. **Opt:** `receipt.mediaAssetId->MediaAsset`, `voidedBy->User`. | **Opt. Concurrency (`__v`)**. `{tripId,-expenseDate}`, `{tripId,category}`, `{tripId,status}`, `{tripId,'participants.userId'}`, `{tripId,paidBy}`. States: `ACTIVE->VOIDED`. |
| 25 | `Settlement` (`expenses/settlement.model.js`) | `settlements` | 0 | **Req:** `tripId->Trip`, `fromUserId/toUserId/recordedBy->User`, `amountMinor`, `currency`, `settlementDate`, `paymentMethod`, `status`. | `{tripId,status,-settlementDate}`. `pre('validate')` rejects `fromUserId === toUserId`. States: `RECORDED->VOIDED`. |
| 26 | `TripBudget` (`expenses/tripBudget.model.js`) | `tripbudgets` | 0 | **Req:** `tripId->Trip`, `totalBudgetMinor`, `currency`, `createdBy/updatedBy->User`. **Opt:** `categoryAllocations[]`, `notes`. | `tripId` (unique). |
| 27 | `TravelPreference` (`recommendations/travelPreference.model.js`) | `travelpreferences` | 1 | **Req:** `userId->User`. **Opt:** `preferredCategories[]`, `preferredTravelStyles[]`, `preferredClimate`, `preferredBudget`, `preferredDurationDays`, `preferredTravelModes[]`, `groupPreference`, `excludedCategories[]`, `excludedCountries[]`. | `userId` (unique). |
| 28 | `RecommendationFeedback` (`recommendations/recommendationFeedback.model.js`) | `recommendationfeedbacks` | 2 | **Req:** `userId->User`, `destinationId->Destination`, `action` (5 enums). **Opt:** `tripId->Trip`, `source` (`DISCOVERY\|SIMILAR\|TRIP`). | `{userId,destinationId,action}` (unique). |
| 29 | `AIConversation` (`ai/ai.conversation.model.js`) | `aiconversations` | 1 | **Req:** `userId->User`. **Opt:** `title`, `status` (`ACTIVE\|ARCHIVED`), `contextMetadata.{activeTripId->Trip,destinationIds[]}`, `memorySummary`, `tokenUsage`, `lastMessageAt`. | `{userId,status,-lastMessageAt}`, `status`, `lastMessageAt`. |
| 30 | `AIMessage` (`ai/ai.message.model.js`) | `aimessages` | 0 | **Req:** `conversationId->AIConversation`, `userId->User`, `role`, `content`. **Opt:** `structuredBlocks[]`, `sources[]` (`verificationStatus`, `isEstimate`, `lastVerifiedAt`), `toolCalls[]`, `pendingActions[]->AIActionProposal`, `metadata`. | `{conversationId,createdAt}`, `userId`. |
| 31 | `AIActionProposal` (`ai/ai.actionProposal.model.js`) | `aiactionproposals` | 0 | **Req:** `conversationId->AIConversation`, `userId->User`, `toolName`, `title`, `summary`, `arguments`, `payloadHash`, `expiresAt`. **Opt:** `status`, timestamps, `executionResult`, `errorMessage`. | `payloadHash`, `{userId,conversationId,status}`. States: `PENDING->CONFIRMED->EXECUTED\|FAILED`, `PENDING->REJECTED\|EXPIRED`. |
| 32 | `AIToolExecution` (`ai/ai.toolExecution.model.js`) | `aitoolexecutions` | 15 | **Req:** `conversationId->AIConversation`, `userId->User`, `toolName`, `category`, `status`. **Opt:** `durationMs`, `errorCode`, `sourceType`. | `conversationId`, `{userId,-createdAt}`. |
| 33 | `AIKnowledgeChunk` (`ai/ai.knowledgeChunk.model.js`) | `aiknowledgechunks` | 123 | **Req:** `documentId`, `chunkIndex`, `chunkHash`, `source`, `sourceType` (11 enums), `title`, `content`. **Opt:** `destinationId->Destination`, `entityType`, `entityId`, `verificationStatus`, `isEstimate`, `lastVerifiedAt`, `embedding[256]`, `embeddingModel`, `version`, `accessScope`, `provenance`. | `{documentId,chunkIndex}` (unique), `text` (`title,content,category`), `sourceType`, `entityType`, `entityId`, `destinationId`. |

---

## 3. Complete Registered Express API Inventory (200 Endpoints + Static Media)

*(Count verification `[VERIFIED: CODE]`: **4** root/docs endpoints + `/media/public/*` static route + **196** endpoints across **15** Express routers.)*

### 3.1 System & Documentation (`app.js`) — 4 API/Docs + 1 Static
| Method | Full Path | Auth / Role | Validation | Handler | Response / Errors |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/media/public/*` | Public static (`index: false`) | None | `express.static` | Static asset (`7d` cache, `CORP: cross-origin`) / `404` |
| `GET` | `/api/v1/health/live` | Public (`generalLimiter`) | None | `app.js` inline | `200` `{ status: 'alive' }` / `429` |
| `GET` | `/api/v1/health` | Public (`generalLimiter`) | None | `app.js` + `getDatabaseStatus` | `200` (`ok`) / `503` (`degraded`) |
| `GET` | `/api/docs.json` | Public | None | `openApiSpec` JSON | `200` (Note: documents 82 paths / 97 ops only) |
| `USE` | `/api/docs` | Public | None | `swaggerUi` | HTML Swagger UI |

### 3.2 Auth & Users (`/api/v1/auth`: 11 routes; `/api/v1/users`: 4 routes)
| Method | Full Path | Auth / Guard | Zod Validation | Service Function | Errors |
| --- | --- | --- | --- | --- | --- |
| `POST` | `/api/v1/auth/register` | Public + `registerLimiter` | `registerValidation` | `registerAccount('CUSTOMER')` | `400`, `409 EMAIL_ALREADY_EXISTS`, `429` |
| `POST` | `/api/v1/auth/register-seller` | Public + `registerLimiter` | `registerValidation` | `registerAccount('SELLER')` | `400`, `409 EMAIL_ALREADY_EXISTS`, `429` |
| `POST` | `/api/v1/auth/verify-email` | Public + `verificationLimiter` | `verifyEmailValidation` | `verifyEmailChallenge` | `400 INVALID_VERIFICATION_CODE` / expired, `429` |
| `POST` | `/api/v1/auth/resend-verification` | Public + `verificationLimiter` | `resendVerificationValidation` | `resendVerificationChallenge` | Enumeration-safe `200`, `429` |
| `POST` | `/api/v1/auth/login` | Public + `loginLimiter` | `loginValidation` | `loginUser` (sets `ww_refresh_token`, `ww_csrf_token`) | `401 INVALID_CREDENTIALS`, `403`, `429` |
| `POST` | `/api/v1/auth/refresh` | Cookie + `verifyCsrf` | None | `refreshUserSession` (rotation + reuse detection) | `401 REFRESH_*`/`TOKEN_REUSE_DETECTED`, `403 CSRF_*` |
| `POST` | `/api/v1/auth/logout` | Optional cookie + `verifyCsrf` | None | `logoutUserSession` | `403 CSRF_*` |
| `GET` | `/api/v1/auth/me` | `authenticate` | None | `getUserProfileById` | `401`, `403`, `404` |
| `POST` | `/api/v1/auth/forgot-password` | Public + `recoveryLimiter` | `forgotPasswordValidation` | `requestPasswordReset` | Enumeration-safe `200`, `429` |
| `POST` | `/api/v1/auth/reset-password` | Public + `recoveryLimiter` | `resetPasswordValidation` | `resetPasswordWithToken` (revokes all sessions) | `400 INVALID_RESET_TOKEN`/expired, `403`, `429` |
| `POST` | `/api/v1/auth/change-password` | `authenticate` | `changePasswordValidation` | `changeUserPassword` (revokes all sessions) | `401 INVALID_CURRENT_PASSWORD`, `400` |
| `GET` | `/api/v1/users/me` | `authenticate` | None | `userService.getUserProfileById` | `401`, `403`, `404` |
| `PATCH` | `/api/v1/users/me` | `authenticate` | `updateProfileValidation` | `userService.updateUserProfile` | `400`, `404` |
| `GET` | `/api/v1/users/me/travel-preferences` | `authenticate` | None | `recommendationService.getMyTravelPreferences` | `401`, `403` |
| `PUT` | `/api/v1/users/me/travel-preferences` | `authenticate` | `upsertTravelPreferencesValidation` | `recommendationService.upsertMyTravelPreferences` | `400 VALIDATION_ERROR` |

### 3.3 Destinations (`/api/v1/destinations`: 6) & Travel Data (`/api/v1/travel-data`: 8; `/api/v1/admin/travel-data`: 27)
- **Public Destinations:** `GET /api/v1/destinations` (`publicDiscoverQueryValidation` -> `listPublicDestinations`), `GET /api/v1/destinations/:slug` (`publicSlugParamValidation` -> `getPublicDestinationBySlug`).
- **Saved Destinations (`CUSTOMER`):** `GET /api/v1/destinations/saved`, `GET /api/v1/destinations/:destinationId/saved-status`, `POST /api/v1/destinations/:destinationId/save` (`409 DESTINATION_ALREADY_SAVED`), `DELETE /api/v1/destinations/:destinationId/save`.
- **Public Travel Data (`PUBLISHED` only):** `GET /api/v1/travel-data/destinations`, `GET /api/v1/travel-data/destinations/:slug`, `GET /api/v1/travel-data/destinations/:id/attractions`, `GET /api/v1/travel-data/destinations/:id/guides`, `GET /api/v1/travel-data/destinations/:id/budget`, `GET /api/v1/travel-data/destinations/:id/sample-itineraries`, `GET /api/v1/travel-data/attractions`, `GET /api/v1/travel-data/activities`.
- **Admin Travel Data (`ADMIN`):**
  - Activities: `GET/POST /api/v1/admin/travel-data/activities`, `PATCH /api/v1/admin/travel-data/activities/:id`.
  - Knowledge CRUD+Moderation (`6` endpoints x `4` resources = `24` routes for `attractions`, `guides`, `budgets`, `sample-itineraries`): `GET`, `POST`, `PATCH /:id`, `PATCH /:id/publish`, `PATCH /:id/reject`, `PATCH /:id/archive`.

### 3.4 Seller Portal (`/api/v1/seller`: 21) & Marketplace + Customer (`/api/v1/marketplace`: 6; `/api/v1/customer`: 7)
- **Seller (`SELLER`, pre-verify ok — 7):** `GET/PUT /profile`, `POST /verification-documents`, `DELETE/GET /verification-documents/:id(/access)`, `GET /verification-status`, `GET /dashboard`.
- **Seller (`SELLER` + `requireVerifiedSeller` — 14):** `POST /media/listings`, `GET/POST /listings`, `GET/PATCH/DELETE /listings/:id`, `POST /listings/:id/submit`, `GET /inquiries`, `GET /inquiries/:id`, `POST /inquiries/:id/respond`, `GET /booking-requests`, `GET /booking-requests/:id`, `POST /booking-requests/:id/respond`, `GET /analytics`.
- **Marketplace (`/api/v1/marketplace`):** `GET /categories`, `GET /sellers/:sellerId`, `GET /listings`, `GET /listings/:slug` (Public); `POST /listings/:listingId/inquiries`, `POST /listings/:listingId/booking-requests` (`CUSTOMER`).
- **Customer Portal (`/api/v1/customer`, `CUSTOMER`):** `GET /inquiries`, `GET /inquiries/:id`, `POST /inquiries/:id/close`, `GET /booking-requests`, `GET /booking-requests/:id`, `POST /booking-requests/:id/cancel`, `POST /booking-requests/:id/create-trip` (`201` creates `Trip` + days/activities only from `ACCEPTED` booking).

### 3.5 Trips, Itinerary, Collaboration, Routing Extensions & Expenses (`/api/v1/trips`: 40 trip routes + 19 expense routes = 59)
- **Invitations:** `GET /invitations/mine`, `POST /invitations/(accept-token|reject-token)`, `POST /invitations/:invitationId/(accept|reject)`.
- **Trip Lifecycle & Budgets:** `POST /`, `GET /`, `GET/PATCH/DELETE /:tripId`, `POST /:tripId/(archive|restore|duplicate)`, `GET/PATCH /:tripId/budget`.
- **Itinerary & Activities:** `GET /:tripId/itinerary`, `POST /:tripId/itinerary/generate-days`, `PATCH /:tripId/itinerary/days/:dayId`, `POST /:tripId/itinerary/days/:dayId/reorder`, `POST /:tripId/itinerary/activities`, `PATCH/DELETE /:tripId/itinerary/activities/:activityId`, `POST /:tripId/itinerary/activities/:activityId/(move|duplicate)`, `PATCH /:tripId/itinerary/activities/:activityId/status`, `POST /:tripId/validate-itinerary`.
- **Members & Comments:** `GET /:tripId/members`, `POST /:tripId/invitations`, `POST /:tripId/invitations/:invitationId/revoke`, `PATCH/DELETE /:tripId/members/:memberId`, `GET/POST /:tripId/comments`, `PATCH/DELETE /:tripId/comments/:commentId`.
- **Trip Intelligence (Phase 6):** `GET /:tripId/recommendations`, `POST /:tripId/route/optimize`, `POST /:tripId/itinerary/optimize`, `POST /:tripId/itinerary/optimize/apply`, `GET /:tripId/feasibility`.
- **Expenses & Settlements (`/api/v1/trips/:tripId/expenses/*` & `PUT /budget`):** `GET /expenses/summary`, `GET /expenses/category-breakdown`, `GET /expenses/member-breakdown`, `GET /expenses/timeline`, `GET /expenses/export` (CSV), `GET /expenses/settlements/summary`, `GET/POST /expenses/settlements`, `GET /expenses/settlements/:settlementId`, `POST /expenses/settlements/:settlementId/void`, `GET/POST /expenses`, `GET/PATCH/DELETE /expenses/:expenseId`, `POST/GET/DELETE /expenses/:expenseId/receipt`, `PUT /budget`.

### 3.6 Recommendations, Routing, AI, Notifications & Admin (`53` routes)
- **Recommendations (`/api/v1/recommendations`: 3):** `GET /destinations` (`optionalAuthenticate`), `GET /similar/:destinationId` (Public), `POST /feedback` (`authenticate`).
- **Routing (`/api/v1/routing`: 2, `authenticate`):** `POST /calculate`, `POST /matrix`.
- **AI Copilot (`/api/v1/ai`: 10, `authenticate` + `aiTurnLimiter`):** `GET /health`, `GET /capabilities`, `POST/GET /conversations`, `GET/PATCH/DELETE /conversations/:conversationId`, `POST /conversations/:conversationId/messages` (JSON or SSE stream; inline Zod `.parse`), `POST /actions/:actionId/(confirm|reject)`.
- **Notifications (`/api/v1/notifications`: 3, `authenticate`):** `GET /`, `PATCH /read-all`, `PATCH /:id/read`.
- **Admin (`/api/v1/admin`: 29, `authenticate` + `ADMIN`):**
  - `GET /overview`; `GET /audit-logs`.
  - Destinations (8): `GET/POST /destinations`, `GET/PATCH/DELETE /destinations/:id`, `PATCH /destinations/:id/(publish|reject|archive)`.
  - Media (4): `GET /media`, `PATCH /media/:id/moderate`, `POST /media/destinations`, `DELETE /media/destinations`.
  - Users (3): `GET /users`, `GET /users/:id`, `PATCH /users/:id/status`.
  - Seller Verifications (5): `GET /sellers/verifications`, `GET /sellers/:id`, `GET /sellers/:id/documents/:docId`, `PATCH /sellers/:id/(approve|reject)`.
  - Listing Moderation (7): `GET /listings`, `GET /listings/:id`, `PATCH /listings/:id/(approve|reject|suspend|reinstate|archive)`.
  *(Exact endpoint total: `4` root/docs routes in `app.js` + `196` modular endpoints across `15` Express routers [`13` route files] = **`200` API/Docs endpoints**, plus `1` static `/media/public/*` route.)*
