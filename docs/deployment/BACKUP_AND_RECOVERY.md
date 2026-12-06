# Backup and Recovery Strategy
- **PostgreSQL**: Daily automated `pg_dump --format=custom` + WAL archiving for Point-in-Time Recovery (PITR). Retain 7 daily, 4 weekly, 12 monthly backups encrypted at rest.
- **Object Storage**: Bucket versioning + cross-region replication.
- **Migration Safety**: Always run `prisma migrate deploy` in CI/CD after taking a pre-migration snapshot; never edit production schema manually.
- **Restore Verification**: Restore testing must be executed on an isolated staging database (`pg_restore`) on a quarterly schedule before claiming production recovery readiness.
