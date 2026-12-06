# Centralized API Error Contract
All errors are normalized by `AllExceptionsFilter`:
```json
{
  "statusCode": 409,
  "code": "OPTIMISTIC_CONCURRENCY_CONFLICT",
  "message": "Task was modified by another user. Refresh and reconcile before saving.",
  "details": { "currentVersion": 2 },
  "requestId": "uuid-v4",
  "timestamp": "2026-11-29T20:35:00.000Z",
  "path": "/api/v1/tasks/..."
}
```
