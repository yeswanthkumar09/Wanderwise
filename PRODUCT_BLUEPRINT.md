# Wanderwise — Product Blueprint

## 1. Product Vision

Wanderwise is a full-stack intelligent travel planning and marketplace platform designed for clarity, collaborative decision-making, and trustworthy travel guidance.

---

## 2. Core User Roles & Capabilities

### A. Customer / Traveler (`CUSTOMER`)
- **Implemented:** Account lifecycle, public & workspace Destination Discovery (with India-first Attractions, Travel Guides, Indicative Daily Budgets, and Sample Itineraries on `DestinationDetailPage`), Saved Destinations, public & workspace Marketplace browsing (`MarketplacePage` with package-type filters & side-by-side comparison, `ListingDetailPage` with itinerary/departure schedules, `PublicSellerProfilePage`), structured service `Inquiry` threads, non-binding `BookingRequest` tracking with explicit `Create Personal Trip` conversion on `ACCEPTED` bookings (`CustomerInquiriesPage`, `CustomerBookingRequestsPage`), Customer Dashboard, Trips/Itineraries/Expenses/Route Planner/Recommendations/AI Copilot (`Phases 4–7`), and `NotificationsPage`.
- **Planned (Phases 4–7):** Personalized recommendations, trip/itinerary builder, route optimization, group voting, budget tracking, feasibility reports, transport comparison, travel companion tools, and AI Travel Copilot.

### B. Seller / Travel Service Provider (`SELLER`)
- **Implemented:** Seller Onboarding (`SellerProfileOnboardingPage` with business profile + private verification document upload/removal/access), verified-seller gated Operations (`SellerDashboardPage`, `SellerListingsPage`, `SellerListingFormPage` including guided `TravelPackageSection` for Fixed-Departure & Flexible packages), customer inquiry responses (`SellerInquiriesPage`), booking request accept/decline workflows (`SellerBookingRequestsPage`), Recharts real-data analytics (`SellerAnalyticsPage`), and notifications (`NotificationsPage`).
- **Planned:** Automated payout settlement / payment gateway flows (out of scope in Phase 3).

### C. Platform Administrator (`ADMIN`)
- **Implemented:** Governance Overview, Destination CRUD + lifecycle, India-First Travel Knowledge Management (`AdminTravelKnowledgePage` at `/admin/content` for attractions, guides, budgets, sample itineraries, and activity taxonomy), Seller Directory (`AdminSellersPage`), Seller Verification queue + private document inspection & history (`AdminSellerVerificationPage`), Marketplace Listing & Package Moderation (`AdminListingModerationPage` with package inspection modal), User status management, and immutable Audit Log inspection.
- **Planned (Phases 4+):** Editorial content management, complaint resolution, and platform-wide analytics.

---

## 3. Booking Request vs. Confirmed Reservation & Payment Semantics (Phase 3)

Wanderwise strictly distinguishes four distinct commercial states so customers and providers are never misled:
1. **Booking Request Submitted (`PENDING`):** Traveler requested a future date and group size against a published listing. No payment occurred and no slot is locked.
2. **Booking Request Accepted (`ACCEPTED`):** Verified provider confirmed operational willingness/availability to accommodate the request. **This is NOT a finalized commercial reservation or payment.**
3. **Confirmed Reservation (Not Implemented in Phase 3):** Guaranteed commercial fulfillment backed by contract/inventory locking.
4. **Completed Payment (Not Implemented in Phase 3):** Financial settlement via a payment gateway. Wanderwise Phase 3 collects zero payment credentials and processes zero transactions.

---

## 3. Destination Data-Quality & Provenance Policy

Every `Destination` record explicitly classifies its data provenance:
- `VERIFIED`: Cross-checked against authoritative primary travel/geographic sources.
- `ADMIN_ENTERED`: Authored and reviewed by platform administrators.
- `EXTERNALLY_SOURCED`: Imported or summarized from named external references (`sourceName`, `sourceUrl`).
- `ESTIMATED`: Indicative ranges (such as `indicativeBudget` with `isEstimate: true`) that are always displayed with an **Estimated** badge.
- `TEST_FIXTURE`: Explicitly tagged local development fixtures (`seedFixtureDestinations.js`) never presented as verified production content.

Missing coordinates or climate/accessibility details are omitted cleanly rather than fabricated. Destination cards never display synthetic ratings, review counts, popularity figures, or uncalculated recommendation scores.
