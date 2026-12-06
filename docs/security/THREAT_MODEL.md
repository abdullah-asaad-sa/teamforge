# Security Threat Model (OWASP ASVS Baseline)
| Threat | Mitigation Implemented | Verified By |
| :--- | :--- | :--- |
| Cross-Tenant Access / IDOR | Server-side `PermissionsService` verifies `WorkspaceMember` & `ProjectMember` on every endpoint | `app.e2e-spec.ts` Test #4 (403) |
| Refresh Token Theft / Replay | SHA-256 hashed tokens, rotation, entire `familyId` revocation on reuse | `app.e2e-spec.ts` Test #2 (401) |
| Stored XSS in Comments | Allow-list HTML sanitizer stripping `<script>`, `<iframe>`, attributes | `app.e2e-spec.ts` Test #5 |
| Malicious File Upload | Server-side magic-byte signature validation (`StorageService.detectAndValidateMime`) | `app.e2e-spec.ts` Test #5 (400 on ELF `.exe`) |
| Unauthorized Attachment Download | Private storage + HMAC-SHA256 expiring signed URLs / S3 presigned URLs | `AttachmentsModule` |
| Unauthorized WebSocket Room Join | JWT handshake + `PermissionsService` check inside `room:join` handler | `RealtimeGateway` |
| Brute Force / Abuse | `@nestjs/throttler` rate limiting + Argon2id hashing + enumeration-safe password reset | `AppModule`, `AuthService` |


## Additional browser-session considerations

- **Cross-Site Request Forgery (CSRF):** Unsafe `/api/v1` methods are rejected when the request Origin is outside the configured allowlist, and auth cookies use SameSite settings. No explicit CSRF double-submit token is implemented in this source snapshot. Reassess this control if the deployment topology requires cross-site cookies.
- **Token exposure through browser script execution:** The API returns tokens in JSON and the web client stores them in `sessionStorage`; HttpOnly cookies are also set but do not prevent JavaScript from reading the separately returned values. An XSS incident could therefore expose active tokens. Consider moving to a cookie-only session flow with an explicit CSRF strategy.
