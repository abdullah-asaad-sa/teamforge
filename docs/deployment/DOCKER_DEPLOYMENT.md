# Docker Deployment
Multi-stage non-root Dockerfiles are provided in `infrastructure/docker/Dockerfile.{api,worker,web}` alongside `docker-compose.yml` (PostgreSQL, Redis, MinIO, API, Worker, Web/Nginx, Prometheus, Grafana).
Run: `cp .env.example .env && docker compose up --build -d`.
