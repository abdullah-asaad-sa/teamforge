# Database Index Strategy
Composite indexes aligned with actual access patterns:
- `Task`: `@@unique([workspaceId, key])`, `@@index([workspaceId, projectId])`, `@@index([projectId, statusId, position])`, `@@index([projectId, dueDate])`, `@@index([parentTaskId])`
- `WorkspaceMember`: `@@unique([workspaceId, userId])`, `@@index([userId])`, `@@index([workspaceId, role])`
- `Project`: `@@unique([workspaceId, key])`, `@@index([workspaceId, status])`
- `Notification`: `@@index([recipientId, readAt, createdAt])`
- `ActivityLog`: `@@index([workspaceId, entityType, entityId])`, `@@index([workspaceId, createdAt])`
- `TaskComment`: `@@index([taskId, createdAt])`
- `WorkspaceInvitation`: `@@index([tokenHash, status])`, `@@index([workspaceId, email, status])`
- `OutboxEvent`: `@@index([status, createdAt])`
