# System Architecture
TeamForge uses a **Modular Monolith** architecture with separated runtime processes (`web`, `api`, `worker`) backed by PostgreSQL 15, Redis 7, and S3-compatible object storage.

```mermaid
flowchart LR
  Web[React + Vite Web App] -->|REST /api/v1 & Socket.IO| API[NestJS Modular Monolith API]
  API -->|Prisma ORM| PG[(PostgreSQL 15)]
  API -->|BullMQ + Redis services| Redis[(Redis 7)]
  API -->|BullMQ Enqueue| Redis
  API -->|S3 SDK / Signed Local| Storage[(S3 / MinIO / Local)]
  Worker[BullMQ Worker Process] -->|Consume Queues & Outbox| Redis
  Worker -->|Read/Write Outbox & Deadlines| PG
  Worker -->|Publish Realtime Events| Redis
  Prometheus[Prometheus] -->|Scrape /api/v1/metrics| API
```
