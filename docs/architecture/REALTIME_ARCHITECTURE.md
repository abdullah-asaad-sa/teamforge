# Real-Time Architecture
- **Transport**: Socket.IO namespace `/realtime` with `@socket.io/redis-adapter` for horizontal multi-instance scaling.
- **Authentication**: JWT verified during WebSocket handshake (`client.handshake.auth.token`); unauthenticated sockets are disconnected immediately.
- **Room Authorization**: Clients automatically join `user:{userId}`. Joining `workspace:{id}`, `project:{id}`, or `task:{id}` via `room:join` strictly invokes `PermissionsService` before allowing `client.join()`.
- **Reliability**: Domain mutations persist an `OutboxEvent` inside the PostgreSQL transaction; `apps/worker` publishes committed events to Redis channel `teamforge:events` and marks the outbox row `PUBLISHED`.
