# TeamForge — Project Assessment (Phase 0)

**Date:** 2026-11-29  
**Workspace:** Greenfield repository (`teamforge/`)  
**Target Architecture:** Multi-Tenant Modular Monolith SaaS (React/Vite + NestJS/Prisma + BullMQ Worker + PostgreSQL + Redis + S3-compatible Storage)

## 1. Environment & Tooling Inspection
| Component | Status | Details |
| :--- | :--- | :--- |
| OS / Hardware | Available | Linux x86_64, 2 vCPUs, 7.8 GiB RAM, 18 GiB free disk |
| Node.js / npm | Available | Node.js `v18.20.4`, npm `9.2.0` |
| pnpm | Installed | `pnpm 9.15.9` (user-level global install) |
| Git | Available | `git 2.39.5` |
| PostgreSQL | Installed & Running | PostgreSQL `15.20` (`127.0.0.1:5432`, DBs: `teamforge`, `teamforge_test`) |
| Redis | Installed & Running | Redis `7.0.15` (`127.0.0.1:6379`) |
| Docker / Compose | Not available in VM | Production-ready `Dockerfile`s and `docker-compose.yml` authored and linted; local execution verified natively against PostgreSQL 15 + Redis 7 |
| MinIO | Not available in VM | S3-compatible `StorageService` implemented with AWS S3 SDK driver + local filesystem fallback driver for local/CI execution |
| k6 | Not installed in VM | Full `k6` load test suite authored in `infrastructure/scripts/load-test.js`; live HTTP benchmark executed via Node.js load runner against live API |

## 2. Key Architectural Decisions (Recorded Upfront)
1. **HTTP Adapter**: Using standard `@nestjs/platform-express` for full compatibility with `cookie-parser`, `helmet`, `multer` (multipart file upload), `@nestjs/swagger`, and `@nestjs/platform-socket.io` + `@socket.io/redis-adapter`. Documented in `docs/decisions/ADR-001-ARCHITECTURE.md`.
2. **Prisma Version**: Uses `prisma@5.22.0` and `@prisma/client@5.22.0` with PostgreSQL 15. The repository currently declares Node.js `>=22 <23` as its supported runtime.
3. **Authentication**: Argon2id (`argon2`) password hashing, short-lived JWT access tokens (15m), and rotating opaque refresh tokens stored as SHA-256 hashes in `UserSession`. The API sets HttpOnly/SameSite cookies and also returns tokens in the JSON response; the web client stores them in `sessionStorage`. Unsafe API methods are checked against the configured Origin allowlist. No explicit CSRF double-submit token implementation is present in this source snapshot.
4. **Multi-Tenancy**: Workspace/project access is enforced by centralized `PermissionsService` checks and scoped Prisma queries against server-side `WorkspaceMember` and `ProjectMember` records. PostgreSQL foreign keys and unique constraints provide relational integrity, but the current schema does not add a composite foreign key proving that each task’s `workspaceId` matches its project’s `workspaceId`.
5. **Storage Abstraction**: `StorageService` supports both S3-compatible object storage (`@aws-sdk/client-s3` + presigned URLs for MinIO/AWS S3) and a local private disk driver (`STORAGE_DRIVER=local`) with HMAC-signed time-limited download tokens and magic-byte MIME validation so attachments work end-to-end without external credentials.
6. **Email Abstraction**: `EmailService` supports SMTP (`nodemailer`) in production and a local capture/in-memory+DB outbox driver (`EMAIL_DRIVER=local`) in development/testing so email verification, password reset, and workspace invitations are fully testable end-to-end.
7. **No AI Scope**: Zero LLM/AI/ML dependencies anywhere in the codebase. All analytics, cycle times, dependency cycle detection (DFS), and workflow validations are strictly deterministic.
