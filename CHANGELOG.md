# Changelog

## [Unreleased] — v1.0.0 release preparation

### Fixed
- Corrected the browser E2E journey to use the Docker Compose URL, the actual UI labels, and a deterministic English starting locale.
- Added an isolated, pinned Playwright runner (`pnpm test:e2e`) so browser-test dependencies do not enter the web runtime bundle.
- Fixed Jest integration-test loading for the sanitizer's ESM dependency chain.
- Passed `DATABASE_URL` explicitly to integration and security tests so Prisma uses the configured test database.
- Aligned email-verification enforcement across login, session refresh, and access-token validation.
- Removed the unused pnpm cache configuration from the Docker smoke job; this prevents a post-job cache-save error after successful container and browser checks.

### Changed
- Reconciled implementation documentation with the current worker consumers, search behavior, and analytics implementation.
- Improved Git ignore rules for local environment files, credentials, and generated artifacts.

## [1.0.0] - 2026-11-29

### Added
- Multi-tenant pnpm monorepo (`apps/api`, `apps/worker`, `apps/web`, `packages/shared-types`, `packages/contracts`, `packages/tsconfig`).
- Normalized PostgreSQL schema with Prisma migrations (`20261129202001_init`) and seed script.
- Full Auth lifecycle (Argon2id, JWT, rotating refresh tokens with reuse family revocation, email verification, password reset, session management).
- Workspaces, members, single-use idempotent invitations, centralized RBAC (`PermissionsService`).
- Projects, visibility policies, milestones, labels, custom workflows (WIP limits & allowed transitions).
- Tasks with human-readable keys, subtasks, DFS cycle-checked dependencies, optimistic concurrency (`version`), bulk operations, and Kanban/List/Calendar/Timeline views.
- Sanitized comments with `@mentions`, magic-byte validated file attachments with signed URLs, single-active-timer time tracking, in-app notifications, workspace search, and project/workspace reporting with CSV export.
- Transactional Outbox + BullMQ background worker + Socket.IO Gateway with Redis Adapter.
- Bilingual English (LTR) & Arabic (RTL) React + Tailwind frontend with Light/Dark themes.
- Docker multi-stage builds, Docker Compose stack, Nginx config, Prometheus/Grafana configs, GitHub Actions CI, k6 load test script, Playwright E2E spec, and full `docs/` engineering suite.
