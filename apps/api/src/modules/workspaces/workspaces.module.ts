import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma, ProjectRole, StatusCategory, WorkspaceRole } from '@prisma/client';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { AuthUser, CurrentUser } from '../../common/decorators/auth.decorator';
import { PrismaService } from '../../common/prisma/prisma.module';
import { RedisService } from '../../common/redis/redis.module';
import { PermissionsService, visibleProjects, visibleWorkspaceTasks, workspaceAdmin } from '../permissions/permissions.module';

class CreateWorkspaceDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

class UpdateWorkspaceDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsBoolean()
  allowBlockedInProgress?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  maxSubtaskDepth?: number;
}

class UpdateMemberRoleDto {
  @IsEnum(WorkspaceRole)
  role: WorkspaceRole;
}

class CreateLabelDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  name: string;

  @IsOptional()
  @IsString()
  color?: string;
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'workspace'
  );
}

export const DEFAULT_WORKFLOW_STATUSES: Array<{
  name: string;
  slug: string;
  color: string;
  category: StatusCategory;
  position: number;
}> = [
  { name: 'Backlog', slug: 'backlog', color: '#64748b', category: StatusCategory.BACKLOG, position: 0 },
  { name: 'To Do', slug: 'todo', color: '#3b82f6', category: StatusCategory.UNSTARTED, position: 1 },
  { name: 'In Progress', slug: 'in_progress', color: '#f59e0b', category: StatusCategory.STARTED, position: 2 },
  { name: 'In Review', slug: 'in_review', color: '#8b5cf6', category: StatusCategory.STARTED, position: 3 },
  { name: 'Done', slug: 'done', color: '#10b981', category: StatusCategory.COMPLETED, position: 4 },
  { name: 'Blocked', slug: 'blocked', color: '#ef4444', category: StatusCategory.BLOCKED, position: 5 },
  { name: 'Cancelled', slug: 'cancelled', color: '#94a3b8', category: StatusCategory.CANCELLED, position: 6 },
];

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
    private readonly redis: RedisService,
  ) {}

  async create(userId: string, dto: CreateWorkspaceDto) {
    const baseSlug = dto.slug ? slugify(dto.slug) : slugify(dto.name);
    let slug = baseSlug;
    const existing = await this.prisma.workspace.findUnique({ where: { slug } });
    if (existing) {
      slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
    }

    return this.prisma.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: {
          name: dto.name.trim(),
          slug,
          description: dto.description,
          members: { create: { userId, role: WorkspaceRole.OWNER } },
        },
      });

      const workflow = await tx.workflow.create({
        data: {
          workspaceId: workspace.id,
          name: 'Default Engineering Workflow',
          description: 'Standard Backlog -> To Do -> In Progress -> In Review -> Done workflow',
          isDefault: true,
        },
      });

      const createdStatuses = [];
      for (const s of DEFAULT_WORKFLOW_STATUSES) {
        const st = await tx.workflowStatus.create({
          data: { workflowId: workflow.id, ...s },
        });
        createdStatuses.push(st);
      }

      // Allow flexible transitions between all statuses except keeping explicit graph records
      const transitions: Array<{ workflowId: string; fromStatusId: string; toStatusId: string }> = [];
      for (const from of createdStatuses) {
        for (const to of createdStatuses) {
          if (from.id !== to.id) {
            transitions.push({ workflowId: workflow.id, fromStatusId: from.id, toStatusId: to.id });
          }
        }
      }
      await tx.workflowTransition.createMany({ data: transitions });

      await tx.label.createMany({
        data: [
          { workspaceId: workspace.id, name: 'Backend', color: '#2563eb' },
          { workspaceId: workspace.id, name: 'Frontend', color: '#7c3aed' },
          { workspaceId: workspace.id, name: 'Security', color: '#dc2626' },
          { workspaceId: workspace.id, name: 'Urgent', color: '#ea580c' },
        ],
      });

      await tx.activityLog.create({
        data: {
          workspaceId: workspace.id,
          actorId: userId,
          entityType: 'WORKSPACE',
          entityId: workspace.id,
          action: 'workspace.created',
          metadata: { name: workspace.name },
        },
      });

      return { ...workspace, role: WorkspaceRole.OWNER, defaultWorkflowId: workflow.id };
    });
  }

  async listForUser(userId: string) {
    const memberships = await this.prisma.workspaceMember.findMany({
      where: { userId },
      include: {
        workspace: {
          include: {
            _count: { select: { members: true, projects: true, tasks: true } },
          },
        },
      },
      orderBy: { joinedAt: 'asc' },
    });

    return memberships.map((m) => ({
      ...m.workspace,
      role: m.role,
      joinedAt: m.joinedAt,
    }));
  }

  async getById(userId: string, workspaceId: string) {
    const member = await this.permissions.requireWorkspaceAccess(userId, workspaceId, 'workspace:read');
    const workspace = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: {
        _count: { select: {
          members: true,
          projects: { where: visibleProjects(userId, member.role) },
          tasks: { where: visibleWorkspaceTasks(userId, member.role) },
        } },
        labels: { orderBy: { name: 'asc' } },
      },
    });
    return { ...workspace, currentUserRole: member.role };
  }

  async update(userId: string, workspaceId: string, dto: UpdateWorkspaceDto) {
    await this.permissions.requireWorkspaceAccess(userId, workspaceId, 'workspace:update');
    const updated = await this.prisma.workspace.update({
      where: { id: workspaceId },
      data: dto,
    });
    await this.redis.invalidatePrefix(`ws:${workspaceId}:`);
    return updated;
  }

  async remove(userId: string, workspaceId: string, confirmSlug: string) {
    await this.permissions.requireWorkspaceAccess(userId, workspaceId, 'workspace:delete');
    const ws = await this.prisma.workspace.findUnique({ where: { id: workspaceId } });
    if (!ws || ws.slug !== confirmSlug) {
      throw new BadRequestException({
        code: 'CONFIRMATION_MISMATCH',
        message: 'Workspace slug confirmation does not match',
      });
    }
    await this.prisma.workspace.delete({ where: { id: workspaceId } });
    await this.redis.invalidatePrefix(`ws:${workspaceId}:`);
    return { deleted: true };
  }

  async listMembers(userId: string, workspaceId: string) {
    await this.permissions.requireWorkspaceAccess(userId, workspaceId, 'workspace:read');
    return this.prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: {
        user: { select: { id: true, email: true, displayName: true, profile: true } },
      },
      orderBy: { joinedAt: 'asc' },
    });
  }

  private async checkMemberChange(tx: Prisma.TransactionClient, userId: string, workspaceId: string, targetUserId: string, role?: WorkspaceRole) {
    await tx.$queryRaw`SELECT id FROM "Workspace" WHERE id = ${workspaceId}::uuid FOR UPDATE`;
    const members = await tx.workspaceMember.findMany({ where: { workspaceId, userId: { in: [userId, targetUserId] } } });
    const actor = members.find((member) => member.userId === userId);
    const target = members.find((member) => member.userId === targetUserId);
    if (!actor || !workspaceAdmin(actor.role)) throw new ForbiddenException('You cannot manage workspace members');
    if (!target) throw new BadRequestException('Member not found');
    if (actor.role !== WorkspaceRole.OWNER && (workspaceAdmin(target.role) || (role && workspaceAdmin(role)))) {
      throw new ForbiddenException('Only a workspace owner can change privileged memberships');
    }
    if (target.role === WorkspaceRole.OWNER && role !== WorkspaceRole.OWNER) {
      const owners = await tx.workspaceMember.count({
        where: { workspaceId, role: WorkspaceRole.OWNER },
      });
      if (owners <= 1) {
        throw new BadRequestException({ code: 'LAST_OWNER', message: 'The workspace must have at least one owner' });
      }
    }
  }

  async updateMemberRole(userId: string, workspaceId: string, targetUserId: string, role: WorkspaceRole) {
    return this.prisma.$transaction(async (tx) => {
      await this.checkMemberChange(tx, userId, workspaceId, targetUserId, role);
      return tx.workspaceMember.update({
        where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
        data: { role },
      });
    });
  }

  async removeMember(userId: string, workspaceId: string, targetUserId: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.checkMemberChange(tx, userId, workspaceId, targetUserId);
      await tx.projectMember.deleteMany({ where: { userId: targetUserId, project: { workspaceId } } });
      await tx.workspaceMember.delete({ where: { workspaceId_userId: { workspaceId, userId: targetUserId } } });
    });
    return { removed: true };
  }

  async listActivity(userId: string, workspaceId: string, limit = 50) {
    const member = await this.permissions.requireWorkspaceAccess(userId, workspaceId, 'workspace:read');
    const managed = workspaceAdmin(member.role) ? [] : await this.prisma.project.findMany({
      where: { workspaceId, members: { some: { userId, role: ProjectRole.PROJECT_MANAGER } } }, select: { id: true },
    });
    return this.prisma.activityLog.findMany({
      where: { workspaceId, ...(workspaceAdmin(member.role) ? {} : {
        OR: [{ projectId: null }, { projectId: { in: managed.map((project) => project.id) } }],
      }) },
      include: { actor: { select: { id: true, displayName: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: Number.isInteger(limit) ? Math.max(1, Math.min(limit, 100)) : 50,
    });
  }

  async listLabels(userId: string, workspaceId: string) {
    await this.permissions.requireWorkspaceAccess(userId, workspaceId, 'workspace:read');
    return this.prisma.label.findMany({ where: { workspaceId }, orderBy: { name: 'asc' } });
  }

  async createLabel(userId: string, workspaceId: string, dto: CreateLabelDto) {
    await this.permissions.requireWorkspaceAccess(userId, workspaceId, 'workspace:manage_labels');
    try {
      return await this.prisma.label.create({
        data: { workspaceId, name: dto.name.trim(), color: dto.color || '#3b82f6' },
      });
    } catch {
      throw new ConflictException({ code: 'LABEL_EXISTS', message: 'A label with this name already exists' });
    }
  }
}

@ApiTags('Workspaces')
@ApiBearerAuth()
@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly service: WorkspacesService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateWorkspaceDto) {
    return this.service.create(user.id, dto);
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.service.listForUser(user.id);
  }

  @Get(':workspaceId')
  get(@CurrentUser() user: AuthUser, @Param('workspaceId') workspaceId: string) {
    return this.service.getById(user.id, workspaceId);
  }

  @Patch(':workspaceId')
  update(@CurrentUser() user: AuthUser, @Param('workspaceId') workspaceId: string, @Body() dto: UpdateWorkspaceDto) {
    return this.service.update(user.id, workspaceId, dto);
  }

  @Delete(':workspaceId')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId') workspaceId: string,
    @Query('confirmSlug') confirmSlug: string,
  ) {
    return this.service.remove(user.id, workspaceId, confirmSlug);
  }

  @Get(':workspaceId/members')
  listMembers(@CurrentUser() user: AuthUser, @Param('workspaceId') workspaceId: string) {
    return this.service.listMembers(user.id, workspaceId);
  }

  @Patch(':workspaceId/members/:memberUserId')
  updateMember(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId') workspaceId: string,
    @Param('memberUserId') memberUserId: string,
    @Body() dto: UpdateMemberRoleDto,
  ) {
    return this.service.updateMemberRole(user.id, workspaceId, memberUserId, dto.role);
  }

  @Delete(':workspaceId/members/:memberUserId')
  removeMember(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId') workspaceId: string,
    @Param('memberUserId') memberUserId: string,
  ) {
    return this.service.removeMember(user.id, workspaceId, memberUserId);
  }

  @Get(':workspaceId/activity')
  activity(@CurrentUser() user: AuthUser, @Param('workspaceId') workspaceId: string, @Query('limit') limit?: string) {
    return this.service.listActivity(user.id, workspaceId, limit ? Number(limit) : 50);
  }

  @Get(':workspaceId/labels')
  labels(@CurrentUser() user: AuthUser, @Param('workspaceId') workspaceId: string) {
    return this.service.listLabels(user.id, workspaceId);
  }

  @Post(':workspaceId/labels')
  createLabel(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId') workspaceId: string,
    @Body() dto: CreateLabelDto,
  ) {
    return this.service.createLabel(user.id, workspaceId, dto);
  }
}

@Module({
  controllers: [WorkspacesController],
  providers: [WorkspacesService],
  exports: [WorkspacesService],
})
export class WorkspacesModule {}
