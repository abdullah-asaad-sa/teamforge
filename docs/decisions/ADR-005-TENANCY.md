# ADR-005: Shared-Schema Multi-Tenancy with Centralized RBAC

Selected shared-schema multi-tenancy with explicit `workspaceId` ownership columns, composite unique constraints for membership and entity keys, and centralized server-side `PermissionsService` enforcement.

**Integrity note:** the current Prisma schema does not add a composite foreign key proving that each task's `workspaceId` matches the `workspaceId` of its referenced project. Backend permission checks and scoped queries are present; adding a database-level cross-reference constraint remains a defense-in-depth improvement.
