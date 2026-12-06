# ADR-004: Socket.IO + Redis Adapter + Transactional Outbox
Selected Socket.IO with `@socket.io/redis-adapter` and a PostgreSQL `OutboxEvent` table so real-time events are never emitted before transaction commit and scale horizontally across multiple API instances.
