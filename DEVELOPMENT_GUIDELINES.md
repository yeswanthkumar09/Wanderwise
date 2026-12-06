# Wanderwise — Development Guidelines

## 1. Codebase Organization

- **`frontend/`:** React.js (JavaScript, `.jsx`/`.js`). Use `@/` path alias mapped to `frontend/src/`.
- **`backend/`:** Node.js + Express modular monolith (`src/modules/<feature>/` containing `*.routes.js`, `*.controller.js`, `*.service.js`, `*.model.js`, `*.validation.js`).
- **`intelligence/`:** Python 3 service *(planned Phases 6–7)*.

---

## 2. Frontend Conventions

1. **Design Token Discipline:** Use semantic Tailwind tokens (`bg-surface-card`, `text-ink-primary`, `border-surface-border`, `bg-action-primary`) defined in `tokens.css`.
2. **Component Reuse:** Compose UI primitives from `@/components/ui`.
3. **Mandatory Page States:** Every data-backed view handles `LoadingState`, `EmptyState`, `ErrorState`, and inline validation feedback.
4. **Role Isolation:** Keep `CustomerLayout`, `SellerLayout`, `AdminLayout`, `AuthenticationLayout`, and `PublicLayout` strictly separated and guarded via `ProtectedRoute` on authenticated views.
5. **Auth & State Boundaries:** Never store refresh tokens or access tokens in `localStorage`/`sessionStorage`; keep access tokens in memory (`useAuthStore`) and refresh tokens in `HttpOnly` cookies via `apiClient.js`.

---

## 3. Backend Conventions

1. **Layered Separation:** Routes define endpoints & middleware; controllers handle HTTP req/res & cookies; services own business logic and Mongoose interactions; validators own Zod schemas.
2. **Validate All Inputs with Zod:** Apply `validateRequest(...)` with `.strict()` object schemas on every write endpoint.
3. **Centralized Errors & Logging:** Throw `AppError` for operational failures, wrap async handlers with `asyncHandler`, and log through `pino` (`logger.js`) so secrets/tokens are automatically redacted.
4. **Linting & Scripts:** Both `frontend/` and `backend/` enforce ESLint (`npm run lint`), Vitest (`npm test`), and explicit dev/start scripts.

---

## 4. Git & Definition of Done

- Pass `npm test`, `npm run lint`, and `npm run build` (frontend) before merging.
- Update `PROJECT_STATUS.md` and `CHANGELOG.md` alongside every phase or module milestone.
- Never commit `.env` files, raw credentials, or synthetic business metrics.
