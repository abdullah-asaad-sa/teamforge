# Production Deployment Topology
- Reverse Proxy / TLS Terminator (Nginx / Cloud LB) routing `/api/*` and `/socket.io/*` to 2+ stateless API replicas and `/` to static SPA assets.
- 2+ Worker replicas consuming BullMQ queues and publishing committed outbox events.
- Managed PostgreSQL 15+ (with PgBouncer connection pooling at high concurrency) and managed Redis 7+.
- S3-compatible object storage (`STORAGE_DRIVER=s3`) and production SMTP (`EMAIL_DRIVER=smtp`).
- Prometheus scraping `/api/v1/metrics` and Grafana dashboards; liveness/readiness probes at `/api/v1/health/{live,ready}`.
