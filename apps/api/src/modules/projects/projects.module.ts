import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  NotificationType,
  Priority,
  ProjectRole,
  ProjectStatus,
  ProjectVisibility,
  StatusCategory,
} from '@prisma/client';
import { IsDateString, IsEnum, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { AuthUser, CurrentUser } from '../../common/decorators/auth.decorator';
import { PrismaService } from '../../common/prisma/prisma.module';
import { PermissionsService, visibleProjects, visibleWorkspaceTasks, visibleTasks } from '../permissions/permissions.module';
import { DEFAULT_WORKFLOW_STATUSES } from '../workspaces/workspaces.module';

class CreateProjectDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @IsString()
  @Matches(/^[A-Z][A-Z0-9]{1,9}$/, { message: 'Project key must be 2-10 uppercase characters (e.g. TF)' })
  key: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsEnum(ProjectVisibility)
  visibility?: ProjectVisibility;

  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @IsOptional()
  @IsUUID()
  managerId?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;
}

class UpdateProjectDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsEnum(ProjectVisibility)
  visibility?: ProjectVisibility;

  @IsOptional()
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;

  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @IsOptional()
  @IsUUID()
  managerId?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string | null;

  @IsOptional()
  @IsDateString()
  dueDate?: string | null;
}

class AddProjectMemberDto {
  @IsUUID()
  userId: string;

  @IsEnum(ProjectRole)
  role: ProjectRole;
}

class CreateMilestoneDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;
}

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
  ) {}

  async create(userId: string, workspaceId: string, dto: CreateProjectDto) {
    await this.permissions.requireWorkspaceAccess(userId, workspaceId, 'workspace:create_project');
    const existing = await this.prisma.project.findUnique({
      where: { workspaceId_key: { workspaceId, key: dto.key } },
    });
    if (existing) {
      throw new ConflictException({ code: 'PROJECT_KEY_EXISTS', message: `Project key ${dto.key} already exists in this workspace` });
    }

    return this.prisma.$transaction(async (tx) => {
      // Create a project-dedicated workflow cloned from default statuses so each project can customize independently
      const workflow = await tx.workflow.create({
        data: { workspaceId, name: `${dto.name.trim()} Workflow`, isDefault: false },
      });
      const createdStatuses = [];
      for (const s of DEFAULT_WORKFLOW_STATUSES) {
        createdStatuses.push(await tx.workflowStatus.create({ data: { workflowId: workflow.id, ...s } }));
      }
      const transitions = [];
      for (const from of createdStatuses) {
        for (const to of createdStatuses) {
          if (from.id !== to.id) {
            transitions.push({ workflowId: workflow.id, fromStatusId: from.id, toStatusId: to.id });
          }
        }
      }
      await tx.workflowTransition.createMany({ data: transitions });

      const project = await tx.project.create({
        data: {
          workspaceId,
          key: dto.key.toUpperCase(),
          name: dto.name.trim(),
          description: dto.description,
          ownerId: userId,
          managerId: dto.managerId || userId,
          workflowId: workflow.id,
          visibility: dto.visibility || ProjectVisibility.WORKSPACE,
          priority: dto.priority || Priority.MEDIUM,
          startDate: dto.startDate ? new Date(dto.startDate) : null,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          members: {
            create: { userId, role: ProjectRole.PROJECT_MANAGER },
          },
        },
        include: {
          workflow: { include: { statuses: { orderBy: { position: 'asc' } } } },
          _count: { select: { tasks: true, members: true, milestones: true } },
        },
      });

      await tx.activityLog.create({
        data: {
          workspaceId,
          projectId: project.id,
          actorId: userId,
          entityType: 'PROJECT',
          entityId: project.id,
          action: 'project.created',
          metadata: { key: project.key, name: project.name },
        },
      });

      return project;
    });
  }

  async list(userId: string, workspaceId: string, filters: { status?: ProjectStatus; search?: string }) {
    const member = await this.permissions.requireWorkspaceAccess(userId, workspaceId, 'workspace:read');
    const projects = await this.prisma.project.findMany({
      where: {
        workspaceId,
        AND: visibleProjects(userId, member.role),
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.search
          ? {
              OR: [
                { name: { contains: filters.search, mode: 'insensitive' } },
                { key: { contains: filters.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        owner: { select: { id: true, displayName: true, email: true } },
        manager: { select: { id: true, displayName: true, email: true } },
        _count: { select: { tasks: { where: visibleWorkspaceTasks(userId, member.role) }, members: true, milestones: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Compute real task completion progress per project in a single grouped query (no N+1)
    const projectIds = projects.map((p) => p.id);
    const completedCounts = projectIds.length
      ? await this.prisma.task.groupBy({
          by: ['projectId'],
          where: {
            projectId: { in: projectIds },
            ...visibleWorkspaceTasks(userId, member.role),
            status: { category: StatusCategory.COMPLETED },
          },
          _count: { _all: true },
        })
      : [];
    const completedMap = new Map(completedCounts.map((c) => [c.projectId, c._count._all]));

    return projects.map((p) => {
      const totalTasks = p._count.tasks;
      const completedTasks = completedMap.get(p.id) || 0;
      return {
        ...p,
        progress: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
        completedTasks,
      };
    });
  }

  async getById(userId: string, projectId: string) {
    const { isManager } = await this.permissions.requireProjectAccess(userId, projectId, 'project:read');
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: {
        owner: { select: { id: true, displayName: true, email: true } },
        manager: { select: { id: true, displayName: true, email: true } },
        workflow: { include: { statuses: { orderBy: { position: 'asc' } }, transitions: true } },
        members: { include: { user: { select: { id: true, displayName: true, email: true } } } },
        milestones: { orderBy: { dueDate: 'asc' } },
        _count: { select: { tasks: { where: visibleTasks(userId, isManager) }, members: true, milestones: true } },
      },
    });
    return project;
  }

  async update(userId: string, projectId: string, dto: UpdateProjectDto) {
    await this.permissions.requireProjectAccess(userId, projectId, 'project:manage');
    return this.prisma.project.update({
      where: { id: projectId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.visibility !== undefined ? { visibility: dto.visibility } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        ...(dto.managerId !== undefined ? { managerId: dto.managerId } : {}),
        ...(dto.startDate !== undefined ? { startDate: dto.startDate ? new Date(dto.startDate) : null } : {}),
        ...(dto.dueDate !== undefined ? { dueDate: dto.dueDate ? new Date(dto.dueDate) : null } : {}),
      },
    });
  }

  async addMember(userId: string, projectId: string, dto: AddProjectMemberDto) {
    const { project } = await this.permissions.requireProjectAccess(userId, projectId, 'project:manage_members');
    const wsMember = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: project.workspaceId, userId: dto.userId } },
    });
    if (!wsMember) {
      throw new BadRequestException({
        code: 'NOT_WORKSPACE_MEMBER',
        message: 'User must be a member of the workspace before joining the project',
      });
    }
    const pm = await this.prisma.projectMember.upsert({
      where: { projectId_userId: { projectId, userId: dto.userId } },
      create: { projectId, userId: dto.userId, role: dto.role },
      update: { role: dto.role },
      include: { user: { select: { id: true, displayName: true, email: true } } },
    });

    await this.prisma.notification.create({
      data: {
        workspaceId: project.workspaceId,
        recipientId: dto.userId,
        type: NotificationType.PROJECT_MEMBER_ADDED,
        title: `Added to project ${project.name}`,
        body: `You were added to ${project.name} (${project.key}) as ${dto.role}.`,
        entityType: 'PROJECT',
        entityId: project.id,
      },
    });
    return pm;
  }

  async removeMember(userId: string, projectId: string, targetUserId: string) {
    await this.permissions.requireProjectAccess(userId, projectId, 'project:manage_members');
    await this.prisma.projectMember.deleteMany({ where: { projectId, userId: targetUserId } });
    return { removed: true };
  }

  async listMilestones(userId: string, projectId: string) {
    await this.permissions.requireProjectAccess(userId, projectId, 'project:read');
    return this.prisma.projectMilestone.findMany({
      where: { projectId },
      include: { _count: { select: { tasks: true } } },
      orderBy: { dueDate: 'asc' },
    });
  }

  async createMilestone(userId: string, projectId: string, dto: CreateMilestoneDto) {
    await this.permissions.requireProjectAccess(userId, projectId, 'project:manage');
    return this.prisma.projectMilestone.create({
      data: {
        projectId,
        name: dto.name.trim(),
        description: dto.description,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
      },
    });
  }

  async toggleMilestoneComplete(userId: string, projectId: string, milestoneId: string, completed: boolean) {
    await this.permissions.requireProjectAccess(userId, projectId, 'project:manage');
    return this.prisma.projectMilestone.update({
      where: { id: milestoneId },
      data: { completedAt: completed ? new Date() : null },
    });
  }
}

@ApiTags('Projects')
@ApiBearerAuth()
@Controller()
export class ProjectsController {
  constructor(private readonly service: ProjectsService) {}

  @Post('workspaces/:workspaceId/projects')
  create(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId') workspaceId: string,
    @Body() dto: CreateProjectDto,
  ) {
    return this.service.create(user.id, workspaceId, dto);
  }

  @Get('workspaces/:workspaceId/projects')
  list(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId') workspaceId: string,
    @Query('status') status?: ProjectStatus,
    @Query('search') search?: string,
  ) {
    return this.service.list(user.id, workspaceId, { status, search });
  }

  @Get('projects/:projectId')
  get(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string) {
    return this.service.getById(user.id, projectId);
  }

  @Patch('projects/:projectId')
  update(
    @CurrentUser() user: AuthUser,
    @Param('projectId') projectId: string,
    @Body() dto: UpdateProjectDto,
  ) {
    return this.service.update(user.id, projectId, dto);
  }

  @Post('projects/:projectId/members')
  addMember(
    @CurrentUser() user: AuthUser,
    @Param('projectId') projectId: string,
    @Body() dto: AddProjectMemberDto,
  ) {
    return this.service.addMember(user.id, projectId, dto);
  }

  @Delete('projects/:projectId/members/:targetUserId')
  removeMember(
    @CurrentUser() user: AuthUser,
    @Param('projectId') projectId: string,
    @Param('targetUserId') targetUserId: string,
  ) {
    return this.service.removeMember(user.id, projectId, targetUserId);
  }

  @Get('projects/:projectId/milestones')
  listMilestones(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string) {
    return this.service.listMilestones(user.id, projectId);
  }

  @Post('projects/:projectId/milestones')
  createMilestone(
    @CurrentUser() user: AuthUser,
    @Param('projectId') projectId: string,
    @Body() dto: CreateMilestoneDto,
  ) {
    return this.service.createMilestone(user.id, projectId, dto);
  }

  @Patch('projects/:projectId/milestones/:milestoneId')
  toggleMilestone(
    @CurrentUser() user: AuthUser,
    @Param('projectId') projectId: string,
    @Param('milestoneId') milestoneId: string,
    @Body() body: { completed: boolean },
  ) {
    return this.service.toggleMilestoneComplete(user.id, projectId, milestoneId, Boolean(body.completed));
  }
}

@Module({
  controllers: [ProjectsController],
  providers: [ProjectsService],
  exports: [ProjectsService],
})
export class ProjectsModule {}
