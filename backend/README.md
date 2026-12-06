# Wanderwise Backend — Modular Monolith API

Node.js + Express.js + MongoDB/Mongoose REST API powering Wanderwise's authentication, session rotation, email delivery, and server-side RBAC foundation.

## Directory Structure

```text
backend/
├── src/
│   ├── config/          # Zod-validated environment configuration (env.js)
│   ├── database/        # Mongoose connection lifecycle & readiness checks
│   ├── docs/            # OpenAPI 3.0 specification served at /api/docs
│   ├── middleware/      # auth, RBAC, ownership, CSRF, rate-limit, Zod validation, error handling
│   ├── modules/
│   │   ├── auth/        # Registration, verification, login, refresh rotation, recovery, password change
│   │   └── users/       # User model & safe profile endpoints
│   ├── services/        # Branded transactional email service (SMTP + test/mock adapter)
│   ├── utils/           # AppError, asyncHandler, crypto helpers, Pino logger with redaction
│   ├── app.js           # Express app factory
│   └── server.js        # Server entrypoint & graceful shutdown
├── tests/
│   ├── helpers/         # Isolated test MongoDB harness
│   ├── unit/            # Env validation & email service unit tests
│   └── integration/     # Supertest suites (auth, sessions, RBAC, infrastructure)
├── .env.example
└── eslint.config.js
```

## Setup & Commands

```bash
cd backend
cp .env.example .env
npm install
npm run dev      # Watch mode server on PORT (default 5000)
npm run start    # Production server start
npm run test     # Vitest + Supertest integration & unit suites
npm run lint     # ESLint checks
```

## Swagger / OpenAPI Documentation

- Interactive UI: `http://localhost:5000/api/docs`
- JSON Specification: `http://localhost:5000/api/docs.json`
