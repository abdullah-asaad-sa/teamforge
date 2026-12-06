# TeamForge — Pre-Release Checklist

**Repository version:** `1.0.0`  
**Preparation review:** 2026-12-06

This checklist separates repository preparation completed in this pass from work that still requires a connected environment or a project-owner decision.

## Prepared in this pass

- [x] Confirmed root, app, package, changelog, and OpenAPI metadata use version `1.0.0`.
- [x] Replaced the repository README with an implementation-aligned project overview and setup guide.
- [x] Added step-by-step GitHub publication instructions for the selected account and suggested repository slug.
- [x] Corrected the browser test's base URL and selectors to match the application UI.
- [x] Added a reproducible Playwright runner that installs a pinned test runtime in a temporary directory and retains failure traces.
- [x] Updated the UI analytics description to remove the unsupported PostgreSQL-aggregation claim.
- [x] Added CI artifact upload for Playwright traces on browser-test failures.
- [x] Updated requirement and architecture notes where the documented implementation previously overstated SQL analytics, full-text search, or active worker queues.
- [x] Expanded `.gitignore` to reduce the chance of committing local environment files and credentials.
- [x] Scanned the source snapshot for common cloud/API token patterns and private-key headers; none were found.

## Required before public release

- [ ] **Choose a license.** No license is included. Select one deliberately; do not publish under an assumed license.
- [ ] **Run the full verification pipeline** in an environment with registry access, pnpm, PostgreSQL, Redis, Docker, and browser dependencies:
  - `pnpm install --frozen-lockfile`
  - `pnpm build`
  - `pnpm test`
  - `pnpm test:integration`
  - `pnpm test:e2e` against a seeded running stack
- [ ] Review the GitHub Actions run after pushing; source-level/static checks are not a substitute for a green CI run.
- [ ] Add current screenshots or a short demo recording from the actual running application.
- [ ] Confirm that all demo data and credentials are clearly restricted to local/demo use.
- [ ] Configure production HTTPS origins, secrets, Redis authentication, SMTP, storage, backups, and monitoring before any live deployment.
- [ ] Review authentication token storage and CSRF defenses: the web client currently keeps access and refresh tokens in `sessionStorage`, and no explicit CSRF double-submit token is implemented.
- [ ] Decide whether the initial GitHub repository should be public or private, and confirm ownership/permission to publish the entire codebase and documentation.

## Known implementation gaps to track

1. The current worker starts BullMQ consumers for `outbox` and `email`; notification, scheduler, and export queue objects exist but do not have dedicated active consumers. Deadline notification creation and outbox recovery currently use periodic timers.
2. Analytics metrics are calculated in the API service from permission-scoped task/time-entry records; the implementation is not exclusively SQL-aggregated.
3. Workspace search uses case-insensitive substring matching, not PostgreSQL full-text search.
4. The Prisma schema has separate foreign keys from `Task.workspaceId` to `Workspace` and `Task.projectId` to `Project`; it does not add a composite database constraint proving that the task's workspace matches its project's workspace. Backend permission checks are present, but a composite integrity constraint would provide defense in depth.
5. The browser E2E journey is now wired into the test command, but it has not been executed in this preparation environment.
6. The checked-in OpenAPI JSON has DTO schemas with empty `properties` objects; improve DTO Swagger metadata and regenerate the document before treating it as a complete API contract.
7. The API returns tokens in JSON as well as setting HttpOnly cookies; the browser stores tokens in `sessionStorage`, and the code has no explicit CSRF double-submit token. Harden this before production use.

## Verification limits for this preparation pass

The archive was inspected and edited locally. This environment did not have pnpm installed and could not download it from the package registry, so dependency installation, application builds, database-backed integration tests, Docker builds, and Playwright browser execution were not run here. No claim of a fresh green build or green test suite is made.
