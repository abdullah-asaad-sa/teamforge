import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.module';

describe('TeamForge API Integration & Security Suite (Real PostgreSQL + Redis)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let ownerToken = '';
  let ownerRefresh = '';
  let ownerId = '';
  let memberToken = '';
  let memberId = '';
  let outsiderToken = '';
  let workspaceAId = '';
  let projectId = '';
  let task1Id = '';
  let task2Id = '';
  let statusInProgressId = '';
  let statusDoneId = '';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    prisma = app.get(PrismaService);
    // Clean test DB cleanly in dependency order
    await prisma.capturedEmail.deleteMany();
    await prisma.outboxEvent.deleteMany();
    await prisma.notification.deleteMany();
    await prisma.activityLog.deleteMany();
    await prisma.attachment.deleteMany();
    await prisma.taskComment.deleteMany();
    await prisma.taskTimeEntry.deleteMany();
    await prisma.taskDependency.deleteMany();
    await prisma.task.deleteMany();
    await prisma.projectMilestone.deleteMany();
    await prisma.projectMember.deleteMany();
    await prisma.project.deleteMany();
    await prisma.workflow.deleteMany();
    await prisma.workspaceInvitation.deleteMany();
    await prisma.workspaceMember.deleteMany();
    await prisma.workspace.deleteMany();
    await prisma.userSession.deleteMany();
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. Health endpoints respond with live & ready status', async () => {
    const live = await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
    expect(live.body.status).toBe('ok');
    const ready = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    expect(ready.body.status).toBe('ready');
    expect(ready.body.dependencies.database).toBe('up');
    expect(ready.body.dependencies.redis).toBe('up');
  });

  it('2. Registers users, verifies email via captured token, logs in, and enforces refresh token reuse revocation', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'owner@acme.test', password: 'Password123!', displayName: 'Alice Owner' })
      .expect(201);

    const captured = await prisma.capturedEmail.findFirst({ where: { to: 'owner@acme.test' } });
    expect(captured?.token).toBeTruthy();

    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .send({ token: captured!.token })
      .expect(200);

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'owner@acme.test', password: 'Password123!' })
      .expect(200);

    ownerToken = loginRes.body.accessToken;
    ownerRefresh = loginRes.body.refreshToken;
    ownerId = loginRes.body.user.id;
    expect(loginRes.body.user.emailVerified).toBe(true);

    // Rotate refresh token once
    const rot1 = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: ownerRefresh })
      .expect(200);

    // Reuse the OLD refresh token -> must trigger family revocation (401)
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: ownerRefresh })
      .expect(401);

    // Even the rotated token from the compromised family is now revoked!
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rot1.body.refreshToken })
      .expect(401);

    // Re-login cleanly for subsequent tests
    const login2 = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'owner@acme.test', password: 'Password123!' })
      .expect(200);
    ownerToken = login2.body.accessToken;

    // Register member + outsider
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'member@acme.test', password: 'Password123!', displayName: 'Bob Member' })
      .expect(201);
    const memberLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'member@acme.test', password: 'Password123!' })
      .expect(200);
    memberToken = memberLogin.body.accessToken;
    memberId = memberLogin.body.user.id;

    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'outsider@evil.test', password: 'Password123!', displayName: 'Eve Outsider' })
      .expect(201);
    const outsiderLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'outsider@evil.test', password: 'Password123!' })
      .expect(200);
    outsiderToken = outsiderLogin.body.accessToken;
  });

  it('3. Creates workspace, invites member, accepts idempotently, and blocks unauthorized access', async () => {
    const wsRes = await request(app.getHttpServer())
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Acme Engineering' })
      .expect(201);
    workspaceAId = wsRes.body.id;

    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceAId}/invitations`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'member@acme.test', role: 'MEMBER' })
      .expect(201);

    const inviteEmail = await prisma.capturedEmail.findFirst({
      where: { to: 'member@acme.test', subject: { contains: 'invited' } },
    });
    expect(inviteEmail?.token).toBeTruthy();

    // Outsider cannot accept member's invitation
    await request(app.getHttpServer())
      .post(`/api/v1/invitations/${inviteEmail!.token}/accept`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    // Member accepts invitation (and repeat acceptance is idempotent)
    await request(app.getHttpServer())
      .post(`/api/v1/invitations/${inviteEmail!.token}/accept`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(201);
    const idemp = await request(app.getHttpServer())
      .post(`/api/v1/invitations/${inviteEmail!.token}/accept`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(201);
    expect(idemp.body.idempotent).toBe(true);
  });

  it('4. Creates project, tasks, enforces optimistic concurrency, dependency cycles, and cross-tenant isolation', async () => {
    const projRes = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceAId}/projects`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Core Platform', key: 'CORE', visibility: 'PRIVATE' })
      .expect(201);
    projectId = projRes.body.id;

    const statuses = projRes.body.workflow.statuses;
    statusInProgressId = statuses.find((s: any) => s.slug === 'in_progress').id;
    statusDoneId = statuses.find((s: any) => s.slug === 'done').id;

    // Member is NOT yet in the PRIVATE project -> 403
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    // Add member as GUEST -> can read and comment, cannot create tasks
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: memberId, role: 'GUEST' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ title: 'Unauthorized Guest Task' })
      .expect(403);

    // Create two tasks as OWNER
    const t1 = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Build Auth Module', priority: 'HIGH', assigneeIds: [ownerId] })
      .expect(201);
    task1Id = t1.body.id;
    expect(t1.body.key).toBe('CORE-1');

    const t2 = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Build Dashboard', priority: 'MEDIUM' })
      .expect(201);
    task2Id = t2.body.id;

    // Cross-tenant IDOR check: Outsider attempts to access workspace, project, and task -> ALL 403
    await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceAId}`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/tasks/${task1Id}`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    // Optimistic concurrency: update succeeds with v1, then fails with 409 using stale v1
    const upd1 = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${task1Id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ expectedVersion: 1, title: 'Build Auth Module v2' })
      .expect(200);
    expect(upd1.body.version).toBe(2);

    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${task1Id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ expectedVersion: 1, title: 'Stale Overwrite Attempt' })
      .expect(409);

    // Dependency: task1 BLOCKS task2
    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${task1Id}/dependencies`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ targetTaskId: task2Id, type: 'BLOCKS' })
      .expect(201);

    // Circular dependency: task2 BLOCKS task1 -> rejected 400
    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${task2Id}/dependencies`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ targetTaskId: task1Id, type: 'BLOCKS' })
      .expect(400);

    // Blocked task2 cannot enter IN_PROGRESS while task1 is not completed -> 400
    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${task2Id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ statusId: statusInProgressId })
      .expect(400);

    // Complete task1 -> now task2 CAN enter IN_PROGRESS
    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${task1Id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ statusId: statusDoneId })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${task2Id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ statusId: statusInProgressId })
      .expect(200);
  });

  it('5. Task-level privacy & TaskHelper delegation, XSS comments, @mentions, attachments, timer & analytics', async () => {
    // Unassigned member cannot access task1 until authorized as helper -> 403
    await request(app.getHttpServer())
      .get(`/api/v1/tasks/${task1Id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    // Owner/Assignee authorizes member as a TaskHelper -> now member can access & comment!
    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${task1Id}/helpers`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: memberId })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/tasks/${task1Id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);

    // Authorized helper/GUEST can comment; XSS script must be stripped; @owner@acme.test creates notification
    const commentRes = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${task1Id}/comments`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ content: '<script>alert("xss")</script><b>Great work</b> @owner@acme.test!' })
      .expect(201);
    expect(commentRes.body.contentHtml).not.toContain('<script>');
    expect(commentRes.body.contentHtml).toContain('<b>Great work</b>');

    const notifs = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(notifs.body.items.some((n: any) => n.type === 'USER_MENTIONED')).toBe(true);

    // Malicious/invalid binary upload rejected
    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${task1Id}/attachments`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .attach('file', Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x00]), 'evil.exe')
      .expect(400);

    // Valid PNG upload + signed download
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const attRes = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${task1Id}/attachments`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .attach('file', validPng, 'diagram.png')
      .expect(201);
    expect(attRes.body.mimeType).toBe('image/png');
    expect(attRes.body.downloadUrl).toContain('sig=');

    // Time tracking: start -> overlapping rejected (409) -> stop
    const timer = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${task1Id}/time-entries/start`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ description: 'Security audit' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${task2Id}/time-entries/start`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/time-entries/${timer.body.id}/stop`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(201);

    // Real Analytics & CSV Export
    const report = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/reports`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(report.body.summary.totalTasks).toBe(2);
    expect(report.body.summary.completedTasks).toBe(1);
    expect(report.body.summary.completionRate).toBe(50);

    const csv = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/reports/export.csv`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(csv.text).toContain('CORE-1');

    // Revoking helper immediately restores 403 restriction
    await request(app.getHttpServer())
      .delete(`/api/v1/tasks/${task1Id}/helpers/${memberId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/tasks/${task1Id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    // Outbox events committed
    const outboxCount = await prisma.outboxEvent.count({ where: { workspaceId: workspaceAId } });
    expect(outboxCount).toBeGreaterThanOrEqual(4);
  });
});
