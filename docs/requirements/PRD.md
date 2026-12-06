# TeamForge — Product Requirements Document (PRD)
TeamForge is a multi-tenant project management and team collaboration SaaS platform built for software engineering teams, startups, and distributed organizations.
## Core Capabilities
1. Multi-tenant organizations & workspaces with role-based access control (`OWNER`, `ADMIN`, `MEMBER`).
2. Project management with private/workspace visibility, milestones, labels, and project roles (`PROJECT_MANAGER`, `PROJECT_MEMBER`, `GUEST`).
3. Configurable workflow engine (custom statuses, WIP limits, allowed transitions).
4. Tasks with human-readable keys (`TF-101`), subtasks, DFS cycle-checked dependencies, optimistic concurrency (`version`), and 4 synchronized views (Kanban, List, Calendar, Timeline/Gantt).
5. Collaboration: sanitized comments with `@mentions`, private signed file attachments, single-active-timer time tracking, real-time Socket.IO sync, and project/workspace reporting with CSV exports.
6. Bilingual English (LTR) and Arabic (RTL) interface with Light/Dark themes and accessibility foundations such as visible focus indicators and reduced-motion support.
7. Strictly deterministic engineering — zero AI/LLM/ML dependencies.
