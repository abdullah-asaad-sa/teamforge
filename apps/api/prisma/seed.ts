import { PrismaClient, Priority, ProjectRole, ProjectVisibility, StatusCategory, TaskType, WorkspaceRole } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  const existing = await prisma.user.findUnique({ where: { email: 'admin@teamforge.dev' } });
  if (existing) {
    console.log('Seed data already exists, skipping.');
    return;
  }

  const passwordHash = await argon2.hash('TeamForge123!', { type: argon2.argon2id });

  const admin = await prisma.user.create({
    data: {
      email: 'admin@teamforge.dev',
      passwordHash,
      displayName: 'Tariq Al-Mansoor',
      emailVerified: true,
      profile: { create: { jobTitle: 'Engineering Manager', locale: 'en', theme: 'light' } },
      notificationPreferences: { create: {} },
    },
  });

  const dev = await prisma.user.create({
    data: {
      email: 'sara@teamforge.dev',
      passwordHash,
      displayName: 'Sara Haddad',
      emailVerified: true,
      profile: { create: { jobTitle: 'Senior Full-Stack Engineer', locale: 'ar', theme: 'light' } },
      notificationPreferences: { create: {} },
    },
  });

  const workspace = await prisma.workspace.create({
    data: {
      name: 'TeamForge Core Engineering',
      slug: 'teamforge-core',
      description: 'Primary engineering workspace for platform delivery and reliability.',
      members: {
        create: [
          { userId: admin.id, role: WorkspaceRole.OWNER },
          { userId: dev.id, role: WorkspaceRole.MEMBER },
        ],
      },
    },
  });

  const workflow = await prisma.workflow.create({
    data: { workspaceId: workspace.id, name: 'Engineering Workflow', isDefault: true },
  });

  const statusDefs = [
    { name: 'Backlog', slug: 'backlog', color: '#64748b', category: StatusCategory.BACKLOG, position: 0 },
    { name: 'To Do', slug: 'todo', color: '#3b82f6', category: StatusCategory.UNSTARTED, position: 1 },
    { name: 'In Progress', slug: 'in_progress', color: '#f59e0b', category: StatusCategory.STARTED, position: 2 },
    { name: 'In Review', slug: 'in_review', color: '#8b5cf6', category: StatusCategory.STARTED, position: 3 },
    { name: 'Done', slug: 'done', color: '#10b981', category: StatusCategory.COMPLETED, position: 4 },
    { name: 'Blocked', slug: 'blocked', color: '#ef4444', category: StatusCategory.BLOCKED, position: 5 },
  ];

  const statuses = [];
  for (const s of statusDefs) {
    statuses.push(await prisma.workflowStatus.create({ data: { workflowId: workflow.id, ...s } }));
  }

  for (const from of statuses) {
    for (const to of statuses) {
      if (from.id !== to.id) {
        await prisma.workflowTransition.create({
          data: { workflowId: workflow.id, fromStatusId: from.id, toStatusId: to.id },
        });
      }
    }
  }

  const project = await prisma.project.create({
    data: {
      workspaceId: workspace.id,
      key: 'TF',
      name: 'Platform v1.0 Launch',
      description: 'Core multi-tenant SaaS architecture, Kanban engine, and real-time sync.',
      ownerId: admin.id,
      managerId: admin.id,
      workflowId: workflow.id,
      visibility: ProjectVisibility.WORKSPACE,
      priority: Priority.HIGH,
      startDate: new Date(),
      dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      taskSequence: 4,
      members: {
        create: [
          { userId: admin.id, role: ProjectRole.PROJECT_MANAGER },
          { userId: dev.id, role: ProjectRole.PROJECT_MEMBER },
        ],
      },
    },
  });

  const milestone = await prisma.projectMilestone.create({
    data: {
      projectId: project.id,
      name: 'GA Release Candidate',
      description: 'Security audit and load verification complete.',
      dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
    },
  });

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;

  await prisma.task.create({
    data: {
      workspaceId: workspace.id,
      projectId: project.id,
      key: 'TF-1',
      title: 'Implement Argon2id authentication and refresh token rotation',
      description: 'Ensure session family revocation on token reuse.',
      type: TaskType.FEATURE,
      priority: Priority.URGENT,
      statusId: statuses[4].id, // Done
      reporterId: admin.id,
      milestoneId: milestone.id,
      startDate: new Date(now - 5 * day),
      dueDate: new Date(now - 1 * day),
      estimatedMinutes: 240,
      startedAt: new Date(now - 4 * day),
      completedAt: new Date(now - 1 * day),
      position: 1000,
      assignees: { create: [{ userId: admin.id }] },
    },
  });

  await prisma.task.create({
    data: {
      workspaceId: workspace.id,
      projectId: project.id,
      key: 'TF-2',
      title: 'Build Kanban drag-and-drop board with optimistic updates',
      description: 'Persist column and position transitions via PATCH /tasks/:id/status.',
      type: TaskType.FEATURE,
      priority: Priority.HIGH,
      statusId: statuses[2].id, // In Progress
      reporterId: admin.id,
      milestoneId: milestone.id,
      startDate: new Date(now - 1 * day),
      dueDate: new Date(now + 4 * day),
      estimatedMinutes: 360,
      startedAt: new Date(now - 1 * day),
      position: 1000,
      assignees: { create: [{ userId: dev.id }] },
    },
  });

  await prisma.task.create({
    data: {
      workspaceId: workspace.id,
      projectId: project.id,
      key: 'TF-3',
      title: 'Add Arabic RTL layout and bilingual i18next dictionaries',
      description: 'Ensure full dir="rtl" mirroring for sidebar, board, and forms.',
      type: TaskType.IMPROVEMENT,
      priority: Priority.MEDIUM,
      statusId: statuses[1].id, // To Do
      reporterId: dev.id,
      milestoneId: milestone.id,
      startDate: new Date(now + 2 * day),
      dueDate: new Date(now + 7 * day),
      estimatedMinutes: 180,
      position: 1000,
      assignees: { create: [{ userId: dev.id }] },
    },
  });

  await prisma.task.create({
    data: {
      workspaceId: workspace.id,
      projectId: project.id,
      key: 'TF-4',
      title: 'Verify cross-tenant isolation and IDOR protections',
      description: 'Run automated Supertest suite against isolated PostgreSQL test DB.',
      type: TaskType.TASK,
      priority: Priority.HIGH,
      statusId: statuses[3].id, // In Review
      reporterId: admin.id,
      milestoneId: milestone.id,
      startDate: new Date(now),
      dueDate: new Date(now + 3 * day),
      estimatedMinutes: 120,
      startedAt: new Date(now),
      position: 1000,
      assignees: { create: [{ userId: admin.id }, { userId: dev.id }] },
    },
  });

  console.log('TeamForge seed completed successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
