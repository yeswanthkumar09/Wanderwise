# Wanderwise — API Architecture

## 1. REST Design Standards

- **Base Prefix:** `/api/v1`
- **Format:** JSON (`Content-Type: application/json`), plus `multipart/form-data` (5 MB max) for destination image uploads.
- **OpenAPI / Swagger:** Interactive UI at `/api/docs` and JSON spec at `/api/docs.json` (`backend/src/docs/openapi.js`).
- **Validation:** Zod middleware (`validateRequest`) on params, queries, and bodies.

---

## 2. Implemented Endpoints (Phases 1–3)

### Health, Auth & Users (Phase 1)
- `GET /api/v1/health/live`, `GET /api/v1/health`
- `POST /api/v1/auth/register`, `POST /api/v1/auth/register-seller`, `POST /api/v1/auth/verify-email`, `POST /api/v1/auth/resend-verification`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`, `POST /api/v1/auth/forgot-password`, `POST /api/v1/auth/reset-password`, `POST /api/v1/auth/change-password`
- `GET /api/v1/users/me`, `PATCH /api/v1/users/me`

### Public Destinations & Saved Destinations (Phase 2)
| Method & Path | Access | Purpose |
| --- | --- | --- |
| `GET /api/v1/destinations` | Public (`PUBLISHED` only) | Paginated search, country/state/type/category/budget/best-time filters, sorting, and geospatial radius query |
| `GET /api/v1/destinations/:slug` | Public (`PUBLISHED` only) | Destination detail + related published destinations |
| `GET /api/v1/destinations/saved` | `CUSTOMER` | Paginated saved destinations for authenticated user |
| `POST /api/v1/destinations/:destinationId/save` | `CUSTOMER` | Save a published destination (prevents duplicates) |
| `DELETE /api/v1/destinations/:destinationId/save` | `CUSTOMER` | Remove saved destination (owner-scoped) |
| `GET /api/v1/destinations/:destinationId/saved-status` | `CUSTOMER` | Check saved status for authenticated user |

### Seller Portal (Phase 3, `SELLER` only)
| Method & Path | Access | Purpose |
| --- | --- | --- |
| `GET /api/v1/seller/profile`, `PUT /api/v1/seller/profile` | `SELLER` (pre-approval allowed) | Retrieve/update `SellerProfile` and submit for verification |
| `POST /api/v1/seller/verification-documents`, `DELETE /api/v1/seller/verification-documents/:id`, `GET /api/v1/seller/verification-documents/:id/access` | `SELLER` (pre-approval allowed) | Private verification doc upload (`PDF/JPEG/PNG/WebP`, 5 MB), removal, and signed access URL |
| `GET /api/v1/seller/verification-status`, `GET /api/v1/seller/dashboard` | `SELLER` | Onboarding status, history, and real DB dashboard counts |
| `POST /api/v1/seller/media/listings` | Verified `SELLER` | Upload listing or brand images (`wanderwise/listings`) |
| `GET/POST /api/v1/seller/listings`, `GET/PATCH/DELETE /api/v1/seller/listings/:id`, `POST /api/v1/seller/listings/:id/submit` | Verified `SELLER` (owner-scoped) | Manage service listings; material edits to `PUBLISHED` reset status to `PENDING_REVIEW` |
| `GET /api/v1/seller/inquiries`, `GET /api/v1/seller/inquiries/:id`, `POST /api/v1/seller/inquiries/:id/respond` | Verified `SELLER` (owner-scoped) | View and answer customer inquiries |
| `GET /api/v1/seller/booking-requests`, `GET /api/v1/seller/booking-requests/:id`, `POST /api/v1/seller/booking-requests/:id/respond` | Verified `SELLER` (owner-scoped) | Accept (`ACCEPTED`) or decline (`REJECTED` + mandatory reason) non-binding booking requests |
| `GET /api/v1/seller/analytics` | Verified `SELLER` | Real DB view, inquiry, and booking-request breakdowns |

### Public Marketplace & Customer Requests (Phase 3)
| Method & Path | Access | Purpose |
| --- | --- | --- |
| `GET /api/v1/marketplace/categories`, `GET /api/v1/marketplace/sellers/:sellerId` | Public | Categories enum + public verified seller summary (excludes private documents/PII) |
| `GET /api/v1/marketplace/listings`, `GET /api/v1/marketplace/listings/:slug` | Public (`PUBLISHED` + active verified seller only) | Search, filter, sort, paginate listings and inspect details |
| `POST /api/v1/marketplace/listings/:listingId/inquiries`, `POST /api/v1/marketplace/listings/:listingId/booking-requests` | `CUSTOMER` | Create customer inquiry or non-binding booking request |
| `GET /api/v1/customer/inquiries`, `GET /api/v1/customer/inquiries/:id`, `POST /api/v1/customer/inquiries/:id/close` | `CUSTOMER` (owner-scoped) | Track and close inquiries |
| `GET /api/v1/customer/booking-requests`, `GET /api/v1/customer/booking-requests/:id`, `POST /api/v1/customer/booking-requests/:id/cancel` | `CUSTOMER` (owner-scoped) | Track non-binding booking requests and cancel `PENDING` requests |

### Notifications (Phase 3, Authenticated)
- `GET /api/v1/notifications`, `PATCH /api/v1/notifications/read-all`, `PATCH /api/v1/notifications/:id/read`

### Administration Governance & Media (Phases 2–3, `ADMIN` only)
| Method & Path | Purpose |
| --- | --- |
| `GET /api/v1/admin/overview` | Real DB counts for destinations, users, pending seller verifications, listings, and recent audit logs |
| `GET /api/v1/admin/destinations`, `POST /api/v1/admin/destinations`, `GET/PATCH/DELETE /api/v1/admin/destinations/:id` | Destination CRUD (DELETE archives if published/referenced) |
| `PATCH /api/v1/admin/destinations/:id/publish`, `reject`, `archive` | Lifecycle transitions with audit logging |
| `POST /api/v1/admin/media/destinations`, `DELETE /api/v1/admin/media/destinations` | Server-validated image upload & unused media cleanup |
| `GET /api/v1/admin/users`, `GET /api/v1/admin/users/:id`, `PATCH /api/v1/admin/users/:id/status` | User directory & suspend/reactivate/disable (sole-admin protected) |
| `GET /api/v1/admin/sellers/verifications`, `GET /api/v1/admin/sellers/:id`, `GET /api/v1/admin/sellers/:id/documents/:docId`, `PATCH /api/v1/admin/sellers/:id/approve`, `reject` | Seller verification queue, profile & private doc access, decision sync & notification |
| `GET /api/v1/admin/listings`, `GET /api/v1/admin/listings/:id`, `PATCH /api/v1/admin/listings/:id/(approve|reject|suspend|reinstate|archive)` | Marketplace listing moderation with audit logging & notifications |
| `GET /api/v1/admin/audit-logs` | Paginated, filtered immutable audit trail |

---

### Implemented Phases 4–8 & India-First Travel Knowledge + Package Endpoints
- **Trips, Itineraries, Expenses & Collaboration (Phases 4–5):** `/api/v1/trips/*`, `/api/v1/trips/:tripId/expenses/*`, `/api/v1/trips/:tripId/settlements/*`, `/api/v1/trips/:tripId/budget/*`
- **Recommendations & Routing (Phase 6 & Phase 8 Integration):** `/api/v1/recommendations/destinations` supports `limit`, `page`, `maxBudget`, `currency`, `category`, `style`, `activityTag`, and `budgetLevel`, normalizing cross-currency budgets and incorporating verified attractions, budgets, and sample itineraries alongside `/api/v1/recommendations/similar/:destinationId` and `/api/v1/routing/*`
- **AI Travel Copilot (Phase 7 & Phase 8 Knowledge Grounding):** `/api/v1/ai/*` exposes SSE streaming, action confirmation (`/actions/:id/confirm`, `/reject`), and read-only Travel Knowledge tools (`searchDestinations`, `getDestinationDetails`, `listDestinationAttractions`, `listDestinationActivities`, `listDestinationGuides`, `listDestinationBudgets`, `listDestinationSampleItineraries`, `recommendDestinations`, `findSimilarDestinations`, `searchTravelInformation`) returning `structuredBlocks` (`activityCards`, `guideCards`, `destinationBudgetCards`, `sampleItineraryCards`, etc.) and `sources` verification/estimate flags.
- **Travel Knowledge Base (`/api/v1/travel-data`, Public Read-Only):**
  - `GET /api/v1/travel-data/destinations`, `GET /api/v1/travel-data/destinations/:slug` (search, country, state, category, activity, budgetLevel, season, pagination, sorting)
  - `GET /api/v1/travel-data/attractions`, `GET /api/v1/travel-data/destinations/:id/attractions`
  - `GET /api/v1/travel-data/activities`
  - `GET /api/v1/travel-data/destinations/:id/guides`
  - `GET /api/v1/travel-data/destinations/:id/budget`
  - `GET /api/v1/travel-data/destinations/:id/sample-itineraries`
- **Admin Travel Knowledge Management (`/api/v1/admin/travel-data`, `ADMIN` only):**
  - `GET/POST/PATCH /api/v1/admin/travel-data/activities`
  - `GET/POST/PATCH` + `PATCH /:id/(publish|reject|archive)` for `attractions`, `guides`, `budgets`, `sample-itineraries`
- **Marketplace Package Discovery & Accepted-Booking Trip Conversion:**
  - `GET /api/v1/marketplace/listings` extended with `packageType` (`FIXED_DEPARTURE | FLEXIBLE`), `minDuration`, `maxDuration`, `departureFrom`, `departureTo`, `travelStyle`, `activityCategory`, `groupSize` (returns summary projections omitting full `itinerary` and `gallery`)
  - `POST /api/v1/marketplace/listings/:listingId/booking-requests` accepts `departureScheduleId` (`FIXED_DEPARTURE`) or `requestedDate` + `requestedEndDate` (`FLEXIBLE`)
  - `POST /api/v1/customer/booking-requests/:id/create-trip` (`CUSTOMER` owner only; creates a personal `Trip` + `ItineraryDay` + `ItineraryActivity` records only from an `ACCEPTED` request)
