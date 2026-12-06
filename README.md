# TeamForge

**Full-Stack Project Management & Team Collaboration Platform**  
A multi-tenant workspace for planning projects, coordinating teams, and managing work through configurable workflows.

<p align="left">
  <img alt="Version" src="https://img.shields.io/badge/version-1.0.0-2563eb?style=flat-square" />
  <img alt="Frontend" src="https://img.shields.io/badge/frontend-React%20%2B%20TypeScript-61dafb?style=flat-square" />
  <img alt="Backend" src="https://img.shields.io/badge/backend-NestJS-e0234e?style=flat-square" />
  <img alt="Database" src="https://img.shields.io/badge/database-PostgreSQL-4169e1?style=flat-square" />
  <img alt="License" src="https://img.shields.io/badge/license-not%20selected-lightgrey?style=flat-square" />
</p>

TeamForge brings workspaces, projects, tasks, workflows, collaboration, and project reporting into one application. It is designed around explicit business rules: workflow transitions, task dependencies, permissions, and concurrency checks are enforced by the backend rather than being treated as presentation-only behavior.

> **Project scope:** TeamForge is a software-engineering and team-collaboration product. Its core workflows are deterministic and rule-based; the platform does not depend on AI/LLM inference.

## Contents

- [Product capabilities](#product-capabilities)
- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Repository structure](#repository-structure)
- [Local development](#local-development)
- [Docker deployment](#docker-deployment)
- [Testing and verification](#testing-and-verification)
- [Security and production notes](#security-and-production-notes)
- [Documentation](#documentation)
- [Current implementation notes](#current-implementation-notes)
- [License](#license)

## Product capabilities

### Workspace and access management

- Multiple workspaces per user, with workspace roles: `OWNER`, `ADMIN`, and `MEMBER`.
- Project-level roles: `PROJECT_MANAGER`, `PROJECT_MEMBER`, and `GUEST`.
- Centralized server-side permission checks for workspace, project, and task operations.
- Workspace invitations and member management.

### Project and task management

- Projects with workspace or private visibility, milestones, and labels.
- Custom workflows with configurable statuses, allowed transitions, and work-in-progress (WIP) limits.
- Tasks with human-readable keys, priorities, assignees, subtasks, labels, due dates, and bulk actions.
- Task dependencies, including blocking relationships, with cycle detection.
- Optimistic concurrency using a task `version` value to detect stale updates.
- Four views over project tasks: Kanban/Board, List, Calendar, and Timeline/Gantt.

### Team collaboration

- Comments with HTML sanitization and `@mentions`.
- File attachments with file-signature validation and signed download links.
- Time entries with protection against overlapping active timers.
- Workspace activity, in-app notifications, people/social features, and direct chat.
- Real-time update delivery through Socket.IO.

### Reporting and localization

- Project and workspace reporting for completion, overdue work, throughput, cycle time, workload, and estimated versus recorded time.
- CSV export for project reports.
- Workspace search across projects, tasks, members, and comments using case-insensitive substring matching.
- English (LTR) and Arabic (RTL) interface support, with light and dark themes.

## Architecture

TeamForge is organized as a **pnpm monorepo** and follows a **Modular Monolith** approach. The web client, API, and background worker run as separate processes, while the API's business modules share one application and relational database.

```mermaid
flowchart TB
    Browser[Browser]
    Web[React Web App\nVite + Tailwind]
    Nginx[Nginx\nDocker deployment]
    API[NestJS API\nModular Monolith]
    Worker[Node.js Background Worker\nBullMQ consumers + timers]
    PG[(PostgreSQL 15\nPrisma ORM)]
    Redis[(Redis 7\nBullMQ + Pub/Sub)]
    Storage[(Local or S3-compatible\nfile storage)]

    Browser -->|Production| Nginx
    Browser -->|Development| Web
    Nginx -->|Static SPA assets| Web
    Nginx -->|/api/v1 and /socket.io proxy| API
    Web -->|REST API via Vite proxy| API
    Web <-->|Socket.IO via Vite proxy| API
    API --> PG
    API --> Redis
    API --> Storage
    Worker <--> Redis
    Worker <--> PG
    API -->|Transactional Outbox| PG
    Worker -->|Publish events| Redis
```

### Request and real-time event flow

1. The web client sends an authenticated request to the versioned REST API (`/api/v1`).
2. Authentication and the centralized permission service validate the session and the caller's workspace/project access.
3. Domain services apply workflow, dependency, and concurrency rules.
4. Business changes, activity records, and outbox events are persisted through PostgreSQL transactions where the operation requires them.
5. The outbox worker publishes committed events through Redis Pub/Sub; the Socket.IO gateway distributes updates to authorized rooms.
6. The client invalidates/refetches the affected TanStack Query data.

The Transactional Outbox Pattern reduces the risk of a successful database update being left without its corresponding real-time event. It does not, by itself, guarantee delivery to a disconnected browser; clients still need to reconnect and refresh their data.

## Technology stack

| Area | Technologies |
|---|---|
| Web | React 18, TypeScript, Vite, Tailwind CSS |
| UI state and data | Zustand, TanStack Query, React Router |
| Forms and validation | React Hook Form, Zod |
| Interaction and localization | dnd-kit, i18next, Socket.IO Client |
| API | Node.js 22, NestJS 10, TypeScript |
| Data access | Prisma ORM 5 |
| Database | PostgreSQL 15 |
| Background jobs and events | Redis 7, BullMQ, Socket.IO, Redis Adapter |
| Authentication | Argon2id, JWT, rotating opaque refresh tokens |
| File storage | Local filesystem or S3-compatible object storage |
| API documentation | Swagger / OpenAPI |
| Runtime and delivery | Docker, Docker Compose, Nginx |
| Observability | Pino logging, Prometheus configuration, health endpoints |

## Repository structure

```text
teamforge/
├── apps/
│   ├── web/                 # React application
│   ├── api/                 # NestJS API and Prisma schema/migrations
│   └── worker/              # Background job consumers and scheduled checks
├── packages/
│   ├── contracts/           # Shared Zod contracts
│   ├── shared-types/        # Shared TypeScript types and constants
│   └── tsconfig/            # Shared TypeScript configuration
├── docs/                    # Requirements, architecture, security, testing, deployment
├── infrastructure/
│   ├── docker/              # API, web, and worker Dockerfiles
│   ├── nginx/               # Nginx configuration
│   ├── monitoring/          # Prometheus configuration
│   └── scripts/             # Load-test scripts
├── scripts/                 # Local verification and browser-test runner
├── .github/workflows/       # GitHub Actions CI
├── docker-compose.yml
├── pnpm-workspace.yaml
└── pnpm-lock.yaml
```

## Local development

### Prerequisites

- Node.js 22.x
- pnpm 9.15.9 (the repository pins this through `packageManager`)
- PostgreSQL 15+
- Redis 7+

### 1. Configure environment

```bash
cp .env.example .env
```

The default `.env.example` values are for local development only. Do not use the sample passwords or secrets in a public deployment.

### 2. Start PostgreSQL and Redis

```bash
docker compose up -d postgres redis
```

### 3. Install dependencies and prepare the database

```bash
pnpm install --frozen-lockfile
pnpm db:generate
pnpm db:migrate
pnpm db:seed
```

The seed creates demo users, a workspace, a project, workflow statuses, and sample tasks. The seeded credentials are for local/demo use only; never reuse them for a public production instance.

### 4. Build and run the applications

```bash
pnpm build
pnpm dev
```

Default local endpoints:

| Service | URL |
|---|---|
| Web app | http://localhost:5173 |
| REST API | http://localhost:4000/api/v1 |
| Swagger UI | http://localhost:4000/api/docs (non-production only) |
| PostgreSQL | localhost:5432 |
| Redis | localhost:6379 |

## Docker deployment

For a local Docker stack:

```bash
cp .env.example .env
docker compose up --build -d
```

The web application is exposed at `http://localhost:8080` by default. The API and worker connect to the Compose-managed PostgreSQL and Redis services.

Before using the stack as a public deployment:

- Set public HTTPS values for `APP_URL`, `API_URL`, `COMPOSE_APP_URL`, and `CORS_ORIGINS` as appropriate for the deployment topology.
- Generate unique, high-entropy hexadecimal values for `JWT_ACCESS_SECRET` and `STORAGE_SIGNING_SECRET` (at least 64 hexadecimal characters, and not equal to each other).
- Set a Redis password of at least 24 characters and configure the same value for the application.
- Configure SMTP and a real sender address; production configuration rejects the local email driver.
- Configure S3 credentials when using S3 storage, or provide durable storage for local attachments.
- Use a managed database, backups, TLS termination, monitoring, and an operational recovery plan.
- Do not expose the demo seed account or local service ports to the public internet.

The API validates required production configuration at startup. See [Production Deployment](docs/deployment/PRODUCTION_DEPLOYMENT.md) and [Backup & Recovery](docs/deployment/BACKUP_AND_RECOVERY.md).

## Testing and verification

```bash
pnpm test               # API unit tests
pnpm test:integration   # API integration/security tests (PostgreSQL + Redis required)
pnpm build              # Build all workspace packages and applications
```

The browser journey is implemented with Playwright. It can be run against a running application stack after seeding the database:

```bash
pnpm db:seed
E2E_BASE_URL=http://127.0.0.1:8080 pnpm test:e2e
```

The `test:e2e` runner installs a pinned Playwright test runtime in a temporary directory and executes the repository's browser tests without adding Playwright to the production web bundle. The first run downloads the Chromium browser. In CI it also installs the required Linux browser dependencies. Failure traces are retained under `test-results/teamforge/` and uploaded by the CI workflow when available.

Performance figures in `docs/testing/TEST_RESULTS.md` and `docs/testing/LOAD_TESTING.md` are historical results from the documented test environment, not a performance guarantee for every deployment.

## Security and production notes

- Passwords are hashed with Argon2id.
- Refresh tokens are stored as hashes and rotated; reuse detection revokes the associated token family.
- Protected API requests validate the JWT and the active server-side session.
- Workspace and project access is checked in server-side domain services.
- Comments are sanitized; uploaded files are checked against supported file signatures.
- Private attachments use signed download URLs.
- Rate limiting, Helmet headers, DTO validation, and production environment checks are configured.

**Hardening still required before production use:** the current browser client also stores bearer and refresh tokens in `sessionStorage` (in addition to the server setting HttpOnly cookies). This means the current flow is not an HttpOnly-cookie-only design. Review the authentication storage model and XSS threat assumptions before using the application with sensitive production data. See [Authentication](docs/api/AUTHENTICATION.md) and [Threat Model](docs/security/THREAT_MODEL.md).

## Documentation

- [Product Requirements Document](docs/requirements/PRD.md)
- [Software Requirements Specification](docs/requirements/SRS.md)
- [System Architecture](docs/architecture/SYSTEM_ARCHITECTURE.md)
- [Module Design](docs/architecture/MODULE_DESIGN.md)
- [Data Flow](docs/architecture/DATA_FLOW.md)
- [Database ERD](docs/database/ERD.md)
- [Data Dictionary](docs/database/DATA_DICTIONARY.md)
- [Authorization Model](docs/security/AUTHORIZATION_MODEL.md)
- [Threat Model](docs/security/THREAT_MODEL.md)
- [API Guide](docs/api/API_GUIDE.md)
- [Testing Strategy](docs/testing/TEST_STRATEGY.md)
- [Local Setup](docs/deployment/LOCAL_SETUP.md)
- [Docker Deployment](docs/deployment/DOCKER_DEPLOYMENT.md)
- [Production Deployment](docs/deployment/PRODUCTION_DEPLOYMENT.md)
- [Release Preparation Checklist](PRE_RELEASE_CHECKLIST.md)
- [Publishing to GitHub](GITHUB_PUBLISHING.md)

## Current implementation notes

The repository includes queue objects for outbox, email, notifications, scheduler, and exports. In the current worker source, dedicated BullMQ consumers are started for **outbox** and **email**; deadline notifications and pending-outbox recovery are handled by periodic timers. Dedicated notification, scheduler, and export queue consumers are not present in this source snapshot.

Analytics metrics are assembled in the API service from permission-scoped task and time-entry data. Workspace search currently uses case-insensitive substring matching rather than PostgreSQL full-text search. These implementation details are documented so the feature description does not imply capabilities that are not present in the source.

## License

No license file has been selected or included yet. Until the project owner chooses and adds a license, do not assume that third parties have permission to reuse, modify, or redistribute this code. Select an appropriate license before describing the repository as open source.
