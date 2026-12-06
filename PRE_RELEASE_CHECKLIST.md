# TeamForge — Pre-Release Checklist

**Repository version:** `1.0.0`  
**Preparation review:** 2026-12-07

This checklist records the current repository state and separates verified CI results from decisions and hardening that still require project-owner input or production-environment work.

## Prepared and verified

- [x] Root, app, package, changelog, and OpenAPI metadata use version `1.0.0`.
- [x] README describes the implemented product, architecture, setup, deployment, known limitations, and current security notes.
- [x] GitHub publication instructions are included.
- [x] Browser E2E journey uses the actual UI labels, Docker Compose URL, and deterministic locale.
- [x] Pinned Playwright runner is isolated from the production web dependencies.
- [x] CI artifact upload is configured for Playwright traces on browser-test failures.
- [x] Architecture and requirements documentation no longer overstate SQL analytics, full-text search, or active worker queues.
- [x] `.gitignore` excludes local environment files, credentials, and generated artifacts.
- [x] Repository snapshot was scanned for common cloud/API token patterns and private-key headers; none were found in that scan.
- [x] Demo seed credentials and `.env.example` are documented as local/development examples and must not be reused in production.
- [x] Full GitHub Actions verification passed on the merged `main` commit `8828b41695fad08b788f7d21701aed4003cc9db9`.
- [x] CI `verify` job passed: dependency installation, package builds, Prisma migrations, typecheck/build, sanitizer runtime check, unit tests, and integration/security tests.
- [x] CI `container-smoke` job passed: Docker Compose build/start, Nginx/readiness and Socket.IO checks, disposable seed, and Playwright browser journey (`1 passed`).
- [x] Fixed the CI post-job cache-save failure in PR #2; the final `main` workflow run completed successfully.

**Verified workflow:** [TeamForge CI run #13](https://github.com/abdullah-asaad-sa/teamforge/actions/runs/47701041806)

## Remaining before publishing a tagged public release

- [ ] **Choose and approve a license.** No `LICENSE` file is present. Do not assume reuse, modification, or redistribution rights without an explicit license and confirmation that all included content may be licensed.
- [ ] Add current screenshots or a short demo recording from the actual running application.
- [ ] Confirm ownership and permission to publish all source code, documentation, images, and other included assets. The repository is currently public.
- [ ] Review and harden authentication token handling: the browser currently stores access and refresh tokens in `sessionStorage` as well as receiving HttpOnly cookies.
- [ ] Review CSRF defenses; the current implementation does not use an explicit CSRF double-submit token.
- [ ] Improve DTO Swagger metadata and regenerate the OpenAPI document; the checked-in JSON currently contains DTO schemas with empty `properties` objects.
- [ ] For a live production deployment, configure HTTPS origins, unique production secrets, Redis authentication, SMTP, durable storage, database backups, monitoring, and an operational recovery plan.

## Known implementation limitations

1. The worker starts dedicated BullMQ consumers for `outbox` and `email`; notification, scheduler, and export queue objects do not have dedicated active consumers. Deadline notification creation and outbox recovery currently use periodic timers.
2. Analytics metrics are calculated in the API service from permission-scoped task and time-entry data; the implementation is not exclusively SQL-aggregated.
3. Workspace search uses case-insensitive substring matching, not PostgreSQL full-text search.
4. The Prisma schema does not add a composite database constraint proving that a task's workspace matches its project's workspace. Backend permission checks are present, but a composite integrity constraint would provide defense in depth.
5. Authentication hardening and complete OpenAPI DTO metadata remain release follow-up work.

## Release verification notes

CI run #13 completed with conclusion `success` on `main`. Both required jobs, `verify` and `container-smoke`, passed. This is evidence that the tested build, automated checks, Docker stack, readiness checks, and browser journey passed in GitHub Actions. It is not a production deployment, penetration test, independent security audit, or guarantee of production readiness.

The previous local preparation environment did not have pnpm installed; the GitHub Actions run above is the authoritative successful build/test evidence for this commit.
