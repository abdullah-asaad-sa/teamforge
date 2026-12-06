# Local Development Setup

1. Ensure Node.js 22.x, pnpm 9.15.9, PostgreSQL 15+, and Redis 7+ are available.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` and `REDIS_HOST`.
3. Run `pnpm install --frozen-lockfile`, then `pnpm db:generate`, `pnpm db:migrate`, and `pnpm db:seed`.
4. Run `pnpm dev` to launch the API (`:4000`), Worker, and Web (`:5173`).
