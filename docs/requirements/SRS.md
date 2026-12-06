# TeamForge — Software Requirements Specification (SRS)
## System Interfaces
- **Web Client (`apps/web`)**: React 18, TypeScript (strict), Vite 5, Tailwind CSS, TanStack Query, Zustand, dnd-kit, Socket.IO Client, i18next.
- **API Server (`apps/api`)**: NestJS 10 (Express adapter), TypeScript, Prisma ORM 5.22, PostgreSQL 15, Redis 7, BullMQ, Socket.IO + Redis Adapter, Swagger/OpenAPI.
- **Background Worker (`apps/worker`)**: Standalone Node.js process with BullMQ consumers for `outbox` and `email`, Redis Pub/Sub event publishing, a periodic pending-outbox recovery sweep, and a periodic upcoming-deadline check. Queue instances for notifications, scheduler, and exports are declared in the API, but dedicated worker consumers for those queues are not present in this source snapshot.
