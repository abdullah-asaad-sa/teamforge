import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.module';

describe('TeamForge Social, People Search, Invitations & Direct Chat E2E Suite', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let aliceToken = '';
  let aliceId = '';
  let bobToken = '';
  let bobId = '';
  let charlieToken = '';
  let charlieId = '';
  let workspaceId = '';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    prisma = app.get(PrismaService);
    await prisma.directMessage.deleteMany();
    await prisma.directConversation.deleteMany();
    await prisma.friendship.deleteMany();
    await prisma.capturedEmail.deleteMany();
    await prisma.outboxEvent.deleteMany();
    await prisma.notification.deleteMany();
    await prisma.activityLog.deleteMany();
    await prisma.task.deleteMany();
    await prisma.project.deleteMany();
    await prisma.workflow.deleteMany();
    await prisma.workspaceInvitation.deleteMany();
    await prisma.workspaceMember.deleteMany();
    await prisma.workspace.deleteMany();
    await prisma.userSession.deleteMany();
    await prisma.user.deleteMany();

    // Register 3 users: Alice, Bob, Charlie
    for (const u of [
      { email: 'alice@social.test', password: 'Password123!', displayName: 'Alice Lead' },
      { email: 'bob@social.test', password: 'Password123!', displayName: 'Bob Architect' },
      { email: 'charlie@social.test', password: 'Password123!', displayName: 'Charlie Designer' },
    ]) {
      await request(app.getHttpServer()).post('/api/v1/auth/register').send(u).expect(201);
    }

    const aLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'alice@social.test', password: 'Password123!' })
      .expect(200);
    aliceToken = aLogin.body.accessToken;
    aliceId = aLogin.body.user.id;

    const bLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'bob@social.test', password: 'Password123!' })
      .expect(200);
    bobToken = bLogin.body.accessToken;
    bobId = bLogin.body.user.id;

    const cLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'charlie@social.test', password: 'Password123!' })
      .expect(200);
    charlieToken = cLogin.body.accessToken;
    charlieId = cLogin.body.user.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. Updates rich profiles and filters People Directory by query, skill, and department', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/users/me/profile')
      .set('Authorization', `Bearer ${bobToken}`)
      .send({
        jobTitle: 'Principal Backend Architect',
        department: 'Platform Engineering',
        location: 'Riyadh',
        bio: 'Builds distributed PostgreSQL and NestJS platforms.',
        skills: ['NestJS', 'PostgreSQL', 'Redis'],
      })
      .expect(200);

    await request(app.getHttpServer())
      .patch('/api/v1/users/me/profile')
      .set('Authorization', `Bearer ${charlieToken}`)
      .send({
        jobTitle: 'Senior UI/UX Designer',
        department: 'Product Design',
        skills: ['Figma', 'Tailwind'],
      })
      .expect(200);

    // Search by skill "PostgreSQL" -> should return Bob only
    const bySkill = await request(app.getHttpServer())
      .get('/api/v1/users/directory?skill=PostgreSQL')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(bySkill.body.length).toBe(1);
    expect(bySkill.body[0].id).toBe(bobId);

    // Search by department "Design" -> should return Charlie only
    const byDept = await request(app.getHttpServer())
      .get('/api/v1/users/directory?department=Design')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(byDept.body.length).toBe(1);
    expect(byDept.body[0].id).toBe(charlieId);
  });

  it('2. Blocks strangers from chatting, then allows chat after Friend Request acceptance', async () => {
    // Strangers Alice & Bob cannot chat yet -> 403
    await request(app.getHttpServer())
      .post('/api/v1/chat/conversations')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ targetUserId: bobId })
      .expect(403);

    // Alice sends friend request to Bob
    const reqRes = await request(app.getHttpServer())
      .post('/api/v1/friends/request')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ addresseeId: bobId })
      .expect(201);
    const friendshipId = reqRes.body.id;

    // Duplicate request rejected -> 409
    await request(app.getHttpServer())
      .post('/api/v1/friends/request')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ addresseeId: bobId })
      .expect(409);

    // Bob sees incoming request
    const bobFriendsBefore = await request(app.getHttpServer())
      .get('/api/v1/friends')
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(200);
    expect(bobFriendsBefore.body.incomingRequests.length).toBe(1);

    // Bob accepts friend request
    await request(app.getHttpServer())
      .post(`/api/v1/friends/${friendshipId}/accept`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(201);

    // Now Alice & Bob CAN open a chat conversation and exchange messages!
    const convRes = await request(app.getHttpServer())
      .post('/api/v1/chat/conversations')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ targetUserId: bobId })
      .expect(201);
    const convId = convRes.body.id;

    await request(app.getHttpServer())
      .post(`/api/v1/chat/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ content: 'مرحباً بوب! هل أنت مستعد لمشروع TeamForge؟' })
      .expect(201);

    // Bob sees 1 unread message in conversation list
    const bobConvs = await request(app.getHttpServer())
      .get('/api/v1/chat/conversations')
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(200);
    expect(bobConvs.body.totalUnread).toBe(1);

    // Bob reads messages -> marks as read
    const msgs = await request(app.getHttpServer())
      .get(`/api/v1/chat/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(200);
    expect(msgs.body.length).toBe(1);
    expect(msgs.body[0].content).toContain('مرحباً بوب');

    // Charlie (non-participant) cannot read Alice & Bob's chat -> 403
    await request(app.getHttpServer())
      .get(`/api/v1/chat/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${charlieToken}`)
      .expect(403);
  });

  it('3. In-app 1-click Workspace Invitation acceptance unlocks Rich Profile projects and teammate Chat', async () => {
    const ws = await request(app.getHttpServer())
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ name: 'TeamForge Arabiya' })
      .expect(201);
    workspaceId = ws.body.id;

    // Alice creates 2 projects (PUB & SEC)
    const pubProj = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ name: 'Public Portal', key: 'PUB', visibility: 'WORKSPACE' })
      .expect(201);
    const pubProjId = pubProj.body.id;
    const doneStatusId = pubProj.body.workflow.statuses.find((s: any) => s.slug === 'done').id;

    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ name: 'Secret Vault', key: 'SEC', visibility: 'PRIVATE' })
      .expect(201);

    // Alice invites Charlie to workspace
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ email: 'charlie@social.test', role: 'MEMBER' })
      .expect(201);

    // Charlie sees pending invitation in GET /invitations/me and accepts in 1 click
    const myInvites = await request(app.getHttpServer())
      .get('/api/v1/invitations/me')
      .set('Authorization', `Bearer ${charlieToken}`)
      .expect(200);
    expect(myInvites.body.length).toBe(1);
    await request(app.getHttpServer())
      .post(`/api/v1/invitations/id/${myInvites.body[0].id}/accept`)
      .set('Authorization', `Bearer ${charlieToken}`)
      .expect(201);

    // RULE 2: Before Alice invites Charlie to a specific project, Alice's profile shows 0 projects to Charlie!
    const profileBefore = await request(app.getHttpServer())
      .get(`/api/v1/users/${aliceId}/profile`)
      .set('Authorization', `Bearer ${charlieToken}`)
      .expect(200);
    expect(profileBefore.body.canChat).toBe(true);
    expect(profileBefore.body.projects.length).toBe(0);

    // Alice explicitly invites Charlie to PUB project -> now ONLY PUB appears on Alice's profile!
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${pubProjId}/members`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ userId: charlieId, role: 'PROJECT_MEMBER' })
      .expect(201);

    const profileAfter = await request(app.getHttpServer())
      .get(`/api/v1/users/${aliceId}/profile`)
      .set('Authorization', `Bearer ${charlieToken}`)
      .expect(200);
    expect(profileAfter.body.projects.length).toBe(1);
    expect(profileAfter.body.projects[0].key).toBe('PUB');

    // RULE 1: Accurate Personal-only Analytics for Member Charlie vs Full Team Analytics for Owner Alice
    // Create 1 task for Alice, and 2 tasks for Charlie (1 Done, 1 To Do)
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${pubProjId}/tasks`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ title: 'Alice Only Task', assigneeIds: [aliceId] })
      .expect(201);
    const cTask1 = await request(app.getHttpServer())
      .post(`/api/v1/projects/${pubProjId}/tasks`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ title: 'Charlie Done Task', assigneeIds: [charlieId] })
      .expect(201);
    // Member Charlie completes his own task -> Project Owner Alice receives instant review notification!
    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${cTask1.body.id}/status`)
      .set('Authorization', `Bearer ${charlieToken}`)
      .send({ statusId: doneStatusId })
      .expect(200);

    const aliceNotifs = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(aliceNotifs.body.items.some((n: any) => n.title.includes('بانتظار المراجعة') && n.title.includes('Charlie Designer'))).toBe(true);
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${pubProjId}/tasks`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ title: 'Charlie Open Task', assigneeIds: [charlieId] })
      .expect(201);

    // Charlie's report -> PERSONAL scope, ONLY Charlie's 2 tasks, exact 50% completion rate, 0 team workload leak!
    const charlieReport = await request(app.getHttpServer())
      .get(`/api/v1/projects/${pubProjId}/reports`)
      .set('Authorization', `Bearer ${charlieToken}`)
      .expect(200);
    expect(charlieReport.body.scope).toBe('PERSONAL');
    expect(charlieReport.body.summary.totalTasks).toBe(2);
    expect(charlieReport.body.summary.completedTasks).toBe(1);
    expect(charlieReport.body.summary.completionRate).toBe(50);
    expect(charlieReport.body.workloadByMember.length).toBe(0);

    // Alice's report -> TEAM scope, all 3 tasks!
    const aliceReport = await request(app.getHttpServer())
      .get(`/api/v1/projects/${pubProjId}/reports`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(aliceReport.body.scope).toBe('TEAM');
    expect(aliceReport.body.summary.totalTasks).toBe(3);

    // Charlie can now chat with Alice directly as workspace teammate!
    const dm = await request(app.getHttpServer())
      .post('/api/v1/chat/conversations')
      .set('Authorization', `Bearer ${charlieToken}`)
      .send({ targetUserId: aliceId })
      .expect(201);
    expect(dm.body.id).toBeTruthy();
  });
});
