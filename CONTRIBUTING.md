# Contributing to TeamForge

1. **Branching**: Create feature branches from `main` (`feat/<scope>`, `fix/<scope>`).
2. **Code Quality**: All TypeScript code uses `strict: true`. Run `pnpm build`, `pnpm test`, and `pnpm test:integration` before opening a PR.
3. **Database Changes**: Never modify PostgreSQL manually. Edit `apps/api/prisma/schema.prisma` and create a migration via `pnpm db:migrate`.
4. **Security**: Never commit `.env` files or secrets. Every new endpoint must enforce server-side authorization via `PermissionsService` and include an automated security test.
5. **No AI Scope**: Do not introduce LLM or ML dependencies; all platform features must remain deterministic.
