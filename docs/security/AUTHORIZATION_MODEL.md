# Authorization Model (RBAC)
Implemented centrally in `apps/api/src/modules/permissions/permissions.module.ts`.
- **Workspace Roles**: `OWNER` (full control including deletion), `ADMIN` (settings, members, invites, projects, labels), `MEMBER` (access permitted projects).
- **Project Roles**: `PROJECT_MANAGER` (manage project, members, workflow, reports, delete tasks), `PROJECT_MEMBER` (create/update tasks, comment, upload, log time), `GUEST` (read & comment only; blocked from creating/editing tasks or viewing reports).
- **Private Projects**: Invisible and inaccessible (`403`) to regular workspace members without an explicit `ProjectMember` record.
