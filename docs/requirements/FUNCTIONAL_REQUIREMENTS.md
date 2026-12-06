# Functional Requirements
- **FR-01 Auth**: Register, verify email, login (Argon2id), rotating refresh tokens with reuse family revocation, password reset, session listing/revocation.
- **FR-02 Multi-Tenancy**: Users belong to multiple workspaces; all workspace/project/task endpoints enforce server-side membership checks.
- **FR-03 Workflows & Tasks**: Server-validated status transitions, WIP limits, blocked-dependency enforcement, subtask hierarchy depth limits, optimistic concurrency (`409 Conflict`).
- **FR-04 Views**: Unified backend endpoints for `/board`, `/tasks` (with filtering & bulk actions), `/calendar`, and `/timeline`.
- **FR-05 Collaboration**: XSS-sanitized comments, `@mention` notifications, magic-byte validated attachments with signed download URLs, overlapping-timer prevention.
- **FR-06 Analytics & Search**: Permission-scoped project/workspace reports for completion rate, cycle time, throughput, workload, and estimated versus recorded time; CSV export; and authorized workspace search. The current search implementation uses case-insensitive substring matching.
