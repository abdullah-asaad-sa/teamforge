# Transaction & Concurrency Design
- **Task Creation**: Atomic `Project.taskSequence` increment + `Task` insert + `ActivityLog` + `OutboxEvent`.
- **Optimistic Concurrency**: `Task.update` executes `updateMany({ where: { id, version: expectedVersion }, data: { ..., version: { increment: 1 } } })`; 0 rows updated returns `409 OPTIMISTIC_CONCURRENCY_CONFLICT` with the latest server record.
- **Invitation Acceptance**: Atomic conditional update `where: { id, status: 'PENDING' }` + `WorkspaceMember.upsert` + `ActivityLog` + `OutboxEvent` prevents double-acceptance races.
- **Refresh Token Rotation**: Atomic creation of replacement `UserSession` + marking old session `revokedAt` & `replacedById`; presenting a revoked token revokes the entire `familyId`.
