# Backend Module Design (`apps/api/src`)
- `common/prisma`, `common/redis`, `common/email`, `common/storage`, `common/queue`, `common/filters`, `common/interceptors`
- `modules/auth` (Argon2id, JWT, rotating sessions, global `JwtAuthGuard`)
- `modules/users` (profile & preferences)
- `modules/permissions` (centralized RBAC policy engine & tenant isolation checks)
- `modules/workspaces`, `modules/invitations`
- `modules/projects`, `modules/workflows` (`workflow.engine.ts`)
- `modules/tasks` (`dependency.graph.ts`, Kanban/Calendar/Timeline views, optimistic concurrency)
- `modules/comments`, `modules/attachments`, `modules/time-tracking`, `modules/notifications`, `modules/search`, `modules/analytics`, `modules/realtime`, `modules/health`
- `modules/social` (people directory, friend requests, relationships) and `modules/chat` (direct conversations and messages)
