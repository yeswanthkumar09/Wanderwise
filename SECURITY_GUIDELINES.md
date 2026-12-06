# Wanderwise — Security Guidelines

## 1. Authentication & Session Security (Phase 1)
- Argon2id password hashing (`select: false` on `passwordHash`).
- Short-lived JWT access tokens (`15m`) stored in client memory only; `HttpOnly` `SameSite=Lax` refresh cookies with SHA-256 hashing and reuse family revocation.
- CSRF double-submit + `Origin`/`Referer` verification on cookie-authenticated endpoints.

## 2. Authorization, RBAC & Data Access Controls (Phases 1–2)
1. **Strict Admin Governance Isolation:** Every `/api/v1/admin/*` route enforces `authenticate` + `authorizeRoles('ADMIN')`.
2. **Draft/Unpublished Privacy:** Public endpoints filter strictly by `status: 'PUBLISHED'`. Customer saved-destination endpoints reject unpublished destination IDs with `404` and scope queries strictly to `req.user.id` (preventing IDOR/BOLA).
3. **Seller Verification Integrity:** Public seller registration always assigns `PENDING_VERIFICATION`; only Admin `approve` transitions `sellerApplicationStatus` to `VERIFIED` so `requireVerifiedSeller` passes.
4. **Sole-Admin Protection:** Admins cannot suspend/disable themselves or the final remaining `ACTIVE` administrator account.
5. **Regex & Query Safety:** Search strings are escaped (`escapeRegex`) before constructing MongoDB `RegExp` queries, and all query params pass strict Zod `.strict()` schemas.

## 3. Media Upload Security (Phase 2)
- Multer v2 enforces memory upload limits (`5 MB` max) and strict MIME allowlist (`image/jpeg`, `image/png`, `image/webp`).
- Cloudinary API secrets never leave the backend.
- `MediaAsset` registry prevents arbitrary client-injected `publicId` values and blocks deleting media still referenced by destinations.

## 4. Immutable Audit Trail & Phase 3 Protections
- All destination, media, seller profile, private verification doc, listing moderation, inquiry response, booking request response, seller verification, and user status mutations write server-side `AuditLog` documents with sanitized metadata (stripping keys matching `password`, `token`, `secret`, `otp`, `code`, `cookie`, `authorization`, `hash`).
- Mongoose pre-hooks block `updateOne`, `updateMany`, `findOneAndUpdate`, `deleteOne`, `deleteMany`, and `findOneAndDelete` on `AuditLog`.
- **Private Verification Document Protection:** Verification documents (`PDF`, `JPEG`, `PNG`, `WebP`, max 5 MB) are uploaded under `visibility: 'PRIVATE'` and private Cloudinary `type: 'authenticated'` / isolated per-user mock paths (`wanderwise/private-seller-docs/<userId>`). They are accessible strictly to the owning seller or an `ADMIN` via signed/authorized access endpoints—never returned on public seller summaries or listing responses.
- **Listing Ownership & Re-Moderation:** Sellers can access/edit/delete only their own listings, and material updates on a `PUBLISHED` listing automatically revert status to `PENDING_REVIEW`.
- **Unverified & Suspended Seller Isolation:** Public discovery filters on `PUBLISHED` listings whose owning seller is both `ACTIVE` and `VERIFIED`, so suspended or unverified providers vanish immediately from public marketplace routes.
- **Customer Inquiry & Booking Isolation:** Customers can view/close/cancel only records matching `req.user.id` and can submit inquiries or booking requests only on eligible `PUBLISHED` listings.
- **Database Transaction Resilience:** `runWithOptionalTransaction` uses MongoDB ACID transactions on replica sets/`mongos` and gracefully runs sequential operations on standalone `mongod` / `MongoMemoryServer`.

---

## 5. Travel Knowledge & Package Security Controls
- **Private Provenance & Draft Protection:** `/api/v1/travel-data/*` filters strictly on `PUBLISHED` records and strips internal `sourceMetadata.verificationNotes` and `rejectionReason`. All write/publish/reject/archive actions require `authenticate` + `authorizeRoles('ADMIN')` and emit immutable `AuditLog` entries.
- **NoSQL Injection & Regex Escaping:** All query filters use strict Zod `.strict()` schemas, Mongo ObjectId validation (`^[a-fA-F0-9]{24}$`), and `escapeRegex()` before building `RegExp` patterns.
- **Travel Package & Booking Guarantees:**
  - `FIXED_DEPARTURE` booking requests validate `departureScheduleId` against listed schedules and capacity without deducting inventory or creating confirmed reservations.
  - `FLEXIBLE` booking requests enforce `flexibleDatePolicy.minAdvanceDays` server-side.
  - Converting an accepted package booking request to a personal `Trip` (`POST /api/v1/customer/booking-requests/:id/create-trip`) enforces customer ownership and strictly requires `status === 'ACCEPTED'`.
- **AI Travel Knowledge & Copilot Grounding Controls (Phase 8):**
  - **No Direct DB Access:** LLM providers interact strictly through Zod-validated, pre-authorized read/write tools in `ai.tool.registry.js`; arbitrary queries and internal fields (`sourceMetadata.verificationNotes`, `rejectionReason`, private user trips) are never exposed.
  - **Live Publication & Moderation Invalidation:** AI search, RAG retrieval (`retrieveKnowledgeChunks`), read tools, and recommendations restrict access to `PUBLISHED` records belonging to `PUBLISHED` parent destinations (`isActive: true` for activities), and immediately prune chunks and clear caches upon moderation/archive/delete mutations.
  - **Honest Financial & Availability Guarantees:** Cross-currency budget comparisons normalize via configurable reference rates with explicit `isEstimate` / unavailable-rate disclosure (never comparing INR and USD numeric figures raw), and all write actions still require hash-verified explicit user confirmation.
