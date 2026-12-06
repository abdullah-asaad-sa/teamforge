# ADR-003: Argon2id + Rotating Refresh Tokens
Selected Argon2id for password hashing and short-lived JWT access tokens paired with SHA-256 hashed rotating refresh tokens stored in `UserSession` with automatic `familyId` revocation upon reuse detection.
