# Wanderwise

**Intelligent Full-Stack Smart Travel Planning and Recommendation Platform**

Wanderwise helps individual travelers and groups discover destinations, receive personalized recommendations, build and optimize itineraries, track travel budgets, collaborate through group voting, evaluate travel feasibility, and interact with an AI Travel Copilot—paired with dedicated portals for travel service providers (sellers) and platform administrators.

---

## Current Phase: Phase 3 — Seller Portal & Marketplace Workflows

Implemented capabilities:
- **Phase 0:** Visual identity, design tokens (Light/Dark/System), typography (`Manrope`, `DM Serif Display`), shared accessible UI primitives, and 5 role-isolated layouts.
- **Phase 1:** Express modular monolith, MongoDB/Mongoose integration, Argon2id + JWT + HttpOnly refresh token rotation with reuse detection, CSRF protection, email delivery, and server-side RBAC.
- **Phase 2:** Destination data architecture (`Destination`, `SavedDestination`, `MediaAsset`), public search/filtering/geospatial discovery, Leaflet interactive maps, Customer saved destinations, Cloudinary/mock image upload adapter, Admin destination governance & lifecycle (`DRAFT -> PENDING_REVIEW -> PUBLISHED / REJECTED -> ARCHIVED`), Seller verification queue, User account governance, immutable `AuditLog` tracking, and Playwright desktop/mobile E2E coverage.
- **Phase 3:** Seller portal (`SellerProfile`, private verification document uploads & access controls, verified-seller dashboard, service listing CRUD/submission, Recharts real-data analytics), Marketplace module (`MarketplaceListing` lifecycle & moderation, public discovery/details/provider profiles, structured customer `Inquiry` and non-binding `BookingRequest` workflows), deduplicated `Notification` + email alerts, Admin listing moderation + seller directory, and desktop/mobile E2E coverage.

Planned modules (Phases 4–7): Trip/Itinerary planner, Group voting, Budget intelligence, Python ML recommendation/feasibility engine, and AI Travel Copilot.

---

## Running Locally & Testing

### Backend (`backend/`)
```bash
cd backend
cp .env.example .env
npm install
npm run dev      # Express API at http://localhost:5000
npm run test     # Vitest + Supertest integration & unit suites
npm run lint     # ESLint
```

### Frontend (`frontend/`)
```bash
cd frontend
npm install
npm run dev      # Vite dev server at http://localhost:5173 (proxies /api -> :5000)
npm run test     # Vitest + React Testing Library suite
npm run lint     # ESLint
npm run build    # Production bundle
```

### End-to-End (`e2e/`)
```bash
npm install
npm run test:e2e # Playwright desktop (1280x800) & mobile (390x844) Chrome suite
```

---

## Documentation Index

| Document | Purpose |
| --- | --- |
| [PROJECT_STATUS.md](./PROJECT_STATUS.md) | Accurate tracking of completed vs. planned capabilities |
| [PRODUCT_BLUEPRINT.md](./PRODUCT_BLUEPRINT.md) | Product vision, personas, RBAC, and destination data-quality policy |
| [UI_UX_DESIGN_SYSTEM.md](./UI_UX_DESIGN_SYSTEM.md) | Color palettes, typography, tokens, component specs, and accessibility |
| [PAGE_AND_NAVIGATION_BLUEPRINT.md](./PAGE_AND_NAVIGATION_BLUEPRINT.md) | Role navigation trees and page inventory |
| [SYSTEM_ARCHITECTURE.md](./SYSTEM_ARCHITECTURE.md) | Modular monolith design, media/audit architecture, and error handling |
| [DATABASE_ARCHITECTURE.md](./DATABASE_ARCHITECTURE.md) | MongoDB/Mongoose collections, geospatial/text indexes, and lifecycle rules |
| [API_ARCHITECTURE.md](./API_ARCHITECTURE.md) | REST conventions, Phase 1–2 endpoints, and OpenAPI docs |
| [DEVELOPMENT_GUIDELINES.md](./DEVELOPMENT_GUIDELINES.md) | Coding conventions, feature folder structure, and PR hygiene |
| [SECURITY_GUIDELINES.md](./SECURITY_GUIDELINES.md) | Auth, RBAC, CSRF, media provenance, and immutable audit controls |
| [TESTING_STRATEGY.md](./TESTING_STRATEGY.md) | Vitest/RTL, Supertest, and Playwright E2E strategy |
| [IMPLEMENTATION_ROADMAP.md](./IMPLEMENTATION_ROADMAP.md) | Phased delivery roadmap |
| [CHANGELOG.md](./CHANGELOG.md) | Versioned record of repository milestones |
