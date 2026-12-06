# ADR-001: Modular Monolith with Express Adapter
Chose a NestJS Modular Monolith with separate API and Worker runtimes over microservices to preserve transactional integrity, simplify operations, and allow future module extraction. Selected `@nestjs/platform-express` for full compatibility with `helmet`, `cookie-parser`, `multer`, Swagger, and Socket.IO Redis Adapter.
