# Testing Strategy
1. **Unit Tests (`jest.config.js`)**: Pure domain rules (`PermissionsService` evaluators, `validateWorkflowTransition`, `wouldCreateBlockingCycle`, `calculateSubtaskProgress`).
2. **Integration & Security Tests (`jest.integration.config.js`)**: Full NestJS app + Supertest against isolated PostgreSQL `teamforge_test` DB and Redis 7.
3. **End-to-End Tests (`apps/web/e2e/teamforge.spec.ts`)**: Playwright browser journey covering locale switching, sign-in, task creation, Kanban/List/Calendar/Timeline navigation, and reports. Run against a seeded running stack with `E2E_BASE_URL=http://127.0.0.1:8080 pnpm test:e2e`. The runner downloads a pinned Playwright runtime and Chromium into a temporary directory.
4. **Load Tests**: `infrastructure/scripts/load-test.js` (k6 100/250/500 VUs) + `scripts/verify-and-bench.mjs` live HTTP runner.
