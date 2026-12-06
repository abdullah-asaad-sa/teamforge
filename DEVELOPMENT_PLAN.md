# TeamForge — Development Plan

## Phase 0: Environment & Assessment
- Inspect runtime environment, install PostgreSQL 15, Redis 7, pnpm 9.
- Produce `PROJECT_ASSESSMENT.md`, `DEVELOPMENT_PLAN.md`, `IMPLEMENTATION_CHECKLIST.md`.

## Phase 1: Requirements & Architecture Documentation
- Author complete `docs/` suite: PRD, SRS, Functional/Non-Functional Requirements, Use Cases, System Architecture, Module Design, Data Flow, Realtime Architecture, ERD (Mermaid), Data Dictionary, Index Strategy, Transaction Design, API Guide, Authentication, Error Contract, Threat Model, Authorization Model, Security Checklist, Test Strategy, Deployment & Backup guides, and ADRs 001–005.

## Phase 2: Monorepo Foundation
- Initialize pnpm workspace (`apps/api`, `apps/worker`, `apps/web`, `packages/shared-types`, `packages/contracts`, `packages/tsconfig`).
- Configure TypeScript strict mode, ESLint, Prettier, environment validation, Prisma schema & initial PostgreSQL migration.

## Phase 3: Authentication, Security & Multi-Tenant Workspaces
- Implement `AuthModule` (register, verify email, login, refresh rotation + reuse detection, logout, forgot/reset password, session list/revoke, change password).
- Implement `UsersModule`, `WorkspacesModule`, `WorkspaceMembersModule`, `InvitationsModule`, `RolesModule` & `PermissionsModule` (centralized RBAC policies + guards).
- Implement tenant isolation enforcement across all queries and mutations.

## Phase 4: Projects, Workflows, Tasks, Subtasks & Dependencies
- Implement `ProjectsModule`, `ProjectMembersModule`, `MilestonesModule`, `LabelsModule`.
- Implement `WorkflowModule` (custom statuses, categories, colors, ordering, allowed transitions, WIP limits, server-side transition enforcement).
- Implement `TasksModule` (human-readable keys like `TF-101`, assignees, watchers, bulk operations, ordering/position, optimistic concurrency via `version`, recurring task rules).
- Implement `SubtasksModule` (cycle prevention, configurable max depth, parent progress calculation) and `TaskDependenciesModule` (BLOCKS/IS_BLOCKED_BY/RELATES_TO, deterministic DFS cycle detection, blocked-status enforcement).

## Phase 5: Frontend Web Application (React + Vite + Tailwind + i18next)
- Build custom TeamForge design system (light/dark theme, semantic tokens, responsive sidebar + topbar, WCAG 2.2 AA accessibility).
- Full bilingual English (LTR) and Arabic (RTL) localization via `i18next`.
- Implement all public pages (Landing, Features, Login, Register, Verify Email, Forgot/Reset Password, Accept Invitation) and authenticated pages (Dashboard, Workspace Switcher/Overview/Settings/Members/Invitations, Projects List/Overview, Kanban Board with dnd-kit, List View with bulk actions, Calendar View, Timeline/Gantt View, Task Details drawer/page, Notifications Center, Activity Feed, Reports & Analytics, Profile/Preferences/Sessions, 404/403/Error pages).

## Phase 6: Collaboration, Real-Time & Background Worker
- Implement `CommentsModule` (sanitized rich text, replies, `@mentions`), `AttachmentsModule` (magic-byte validation, S3/local signed URLs), `TimeTrackingModule` (single active timer + manual entries), `NotificationsModule`, `ActivityLogsModule`, `AuditModule`.
- Implement `OutboxEvent` transactional outbox + `RealtimeModule` (Socket.IO Gateway + Redis adapter + room authorization).
- Implement `apps/worker` (BullMQ queues: email, notifications, outbox publisher, deadline reminders, recurring tasks, cleanup, exports).

## Phase 7: Search, Filtering, Analytics, Reports & Exports
- PostgreSQL full-text search across authorized projects, tasks, workspace members, and comments.
- Multi-field task filtering + cursor/offset pagination.
- Real SQL/Prisma-aggregated project & workspace analytics (completion rate, priority/status breakdown, member workload, milestone progress, estimated vs actual time, throughput, average cycle time) + CSV/JSON exports.

## Phase 8: Security, Performance & Automated Testing
- Unit tests (Jest) for workflow engine, dependency cycle detection, RBAC policies, concurrency, progress calculations.
- Integration & Security tests (Supertest against real `teamforge_test` PostgreSQL + Redis) covering auth flows, token reuse revocation, cross-tenant isolation, IDOR, guest restrictions, optimistic concurrency conflicts, outbox events, and WebSocket room authorization.
- E2E tests (Playwright) & Load test scripts (`k6` + live benchmark).

## Phase 9: DevOps, Deployment & Final Delivery
- Production multi-stage Dockerfiles (`api`, `worker`, `web`), `docker-compose.yml`, Nginx config, Prometheus + Grafana configs, GitHub Actions CI workflow.
- Update `docs/IMPLEMENTATION_STATUS.md`, `docs/testing/TEST_RESULTS.md`, `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`.
- Package verified deliverable and produce final engineering report.
