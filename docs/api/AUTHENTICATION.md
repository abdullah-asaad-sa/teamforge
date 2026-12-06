# Authentication Specification
- Passwords hashed with `argon2id`.
- Access tokens: HS256 JWT (`15m` default TTL), accepted via `Authorization: Bearer <token>` or HttpOnly `tf_access_token` cookie.
- Every protected request validates both JWT signature AND active non-revoked `UserSession` in PostgreSQL.
- Refresh tokens: 48-byte random opaque tokens stored as SHA-256 hashes in `UserSession`. Rotation revokes old token; reuse revokes the entire `familyId`.


## Browser token storage note
The API sets HttpOnly/SameSite cookies on login and refresh responses, but it also returns the access and refresh tokens in the JSON response. The current React client stores both values in `sessionStorage` and sends the access token as a Bearer token. Therefore, the current browser flow is not an HttpOnly-cookie-only design.

The API applies an Origin allowlist check to unsafe methods under `/api/v1`, but this source snapshot does not implement a CSRF double-submit token. Review this design together with the XSS threat model before deploying with sensitive production data, especially if the frontend and API are hosted on different sites.
