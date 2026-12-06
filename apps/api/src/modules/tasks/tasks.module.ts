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
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  DependencyType,
  NotificationType,
  Priority,
  Prisma,
  StatusCategory,
  TaskType,
} from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { v4 as uuidv4 } from 'uuid';
import { RealtimeEventName } from '@teamforge/shared-types';
import { AuthUser, CurrentUser } from '../../common/decorators/auth.decorator';
import { PrismaService } from '../../common/prisma/prisma.module';
import { QueueService } from '../../common/queue/queue.module';
import { PermissionsService, projectMembersWithAccess, taskMembersWithAccess, visibleTasks, visibleWorkspaceTasks } from '../permissions/permissions.module';
import { RealtimeGateway, RealtimeModule } from '../realtime/realtime.module';
import { validateWorkflowTransition } from '../workflows/workflow.engine';
import { calculateSubtaskProgress, wouldCreateBlockingCycle } from './dependency.graph';

class CreateTaskDto {
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  description?: string;

  @IsOptional()
  @IsEnum(TaskType)
  type?: TaskType;

  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @IsOptional()
  @IsUUID()
  statusId?: string;

  @IsOptional()
  @IsUUID()
  parentTaskId?: string | null;

  @IsOptional()
  @IsUUID()
  milestoneId?: string | null;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  assigneeIds?: string[];

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  labelIds?: string[];

  @IsOptional()
  @IsDateString()
  startDate?: string | null;

  @IsOptional()
  @IsDateString()
  dueDate?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  estimatedMinutes?: number | null;

  @IsOptional()
  @IsString()
  recurrenceRule?: string | null;
}

class UpdateTaskDto {
  @IsInt()
  @Min(1)
  expectedVersion: number;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  description?: string;

  @IsOptional()
  @IsEnum(TaskType)
  type?: TaskType;

  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @IsOptional()
  @IsUUID()
  milestoneId?: string | null;

  @IsOptional()
  @IsDateString()
  startDate?: string | null;

  @IsOptional()
  @IsDateString()
  dueDate?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  estimatedMinutes?: number | null;

  @IsOptional()
  @IsNumber()
  position?: number;

  @IsOptional()
  @IsString()
  recurrenceRule?: string | null;
}

class TransitionTaskStatusDto {
  @IsUUID()
  statusId: string;

  @IsOptional()
  @IsNumber()
  position?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  expectedVersion?: number;
}

class SetAssigneesDto {
  @IsArray()
  @IsUUID('4', { each: true })
  assigneeIds: string[];
}

class SetLabelsDto {
  @IsArray()
  @IsUUID('4', { each: true })
  labelIds: string[];
}

class AddHelperDto {
  @IsUUID()
  userId: string;
}

class AddDependencyDto {
  @IsUUID()
  targetTaskId: string;

  @IsEnum(DependencyType)
  type: DependencyType;
}

class BulkTaskActionDto {
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  taskIds: string[];

  @IsOptional()
  @IsUUID()
  statusId?: string;

  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @IsOptional()
  archive?: boolean;
}

const TASK_LIST_INCLUDE = {
  status: true,
  reporter: { select: { id: true, displayName: true, email: true } },
  assignees: { include: { user: { select: { id: true, displayName: true, email: true } } } },
  helpers: { include: { user: { select: { id: true, displayName: true, email: true } } } },
  labels: { include: { label: true } },
  milestone: { select: { id: true, name: true, dueDate: true } },
  parentTask: { select: { id: true, key: true, title: true } },
  _count: { select: { subtasks: true, comments: true, attachments: true } },
} satisfies Prisma.TaskInclude;

function taskReadInclude(userId: string, isManager: boolean) {
  return {
    ...TASK_LIST_INCLUDE,
    parentTask: isManager ? TASK_LIST_INCLUDE.parentTask : false,
    _count: { select: { subtasks: { where: visibleTasks(userId, isManager) }, comments: true, attachments: true } },
  } satisfies Prisma.TaskInclude;
}

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
    private readonly queueService: QueueService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async create(userId: string, projectId: string, dto: CreateTaskDto) {
    const { project, isManager } = await this.permissions.requireProjectAccess(userId, projectId, 'task:create');
    if (!dto.title.trim()) throw new BadRequestException('A task title is required');
    const labelIds = [...new Set(dto.labelIds ?? [])];
    const [labelCount, milestone] = await Promise.all([
      labelIds.length ? this.prisma.label.count({ where: { workspaceId: project.workspaceId, id: { in: labelIds } } }) : 0,
      dto.milestoneId ? this.prisma.projectMilestone.findFirst({ where: { id: dto.milestoneId, projectId }, select: { id: true } }) : null,
    ]);
    if (labelCount !== labelIds.length) throw new BadRequestException('All labels must belong to the workspace');
    if (dto.milestoneId && !milestone) throw new BadRequestException('Milestone must belong to this project');
    if (dto.startDate && dto.dueDate && new Date(dto.startDate) > new Date(dto.dueDate)) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: 'تاريخ البدء يجب أن يكون قبل أو مساوياً لتاريخ الاستحقاق',
      });
    }
    const workspace = await this.prisma.workspace.findUnique({ where: { id: project.workspaceId } });

    const statuses = await this.prisma.workflowStatus.findMany({
      where: { workflowId: project.workflowId },
      orderBy: { position: 'asc' },
    });
    if (statuses.length === 0) throw new BadRequestException('Project workflow has no statuses');

    const targetStatus = dto.statusId
      ? statuses.find((s) => s.id === dto.statusId)
      : statuses.find((s) => s.category === StatusCategory.UNSTARTED) || statuses[0];
    if (!targetStatus) throw new BadRequestException('Invalid statusId for this project workflow');

    let hierarchyDepth = 0;
    if (dto.parentTaskId) {
      const { task: parent } = await this.permissions.requireTaskAccess(userId, dto.parentTaskId, 'project:read');
      if (parent.projectId !== projectId || parent.archivedAt) {
        throw new BadRequestException('Parent task must belong to the same project');
      }
      hierarchyDepth = parent.hierarchyDepth + 1;
      if (hierarchyDepth > (workspace?.maxSubtaskDepth ?? 3)) {
        throw new BadRequestException({
          code: 'MAX_SUBTASK_DEPTH_EXCEEDED',
          message: `Maximum subtask hierarchy depth (${workspace?.maxSubtaskDepth ?? 3}) exceeded`,
        });
      }
    }

    // Prevent non-manager from being locked out of a task/subtask they just created
    let effectiveAssigneeIds = dto.assigneeIds ? [...new Set(dto.assigneeIds)] : [];
    if (!isManager && effectiveAssigneeIds.length === 0) {
      effectiveAssigneeIds = [userId];
    }
    if (effectiveAssigneeIds.length > 0) {
      const validMembers = await this.prisma.workspaceMember.count({
        where: { ...projectMembersWithAccess(project), userId: { in: effectiveAssigneeIds } },
      });
      if (validMembers !== effectiveAssigneeIds.length) {
        throw new BadRequestException('All assignees must have access to this project');
      }
    }

    const eventId = uuidv4();
    const { task, outbox } = await this.prisma.$transaction(async (tx) => {
      const updatedProject = await tx.project.update({
        where: { id: projectId },
        data: { taskSequence: { increment: 1 } },
      });
      const key = `${updatedProject.key}-${updatedProject.taskSequence}`;

      if (targetStatus.wipLimit && targetStatus.wipLimit > 0) {
        const active = await tx.task.count({ where: { projectId, statusId: targetStatus.id, archivedAt: null } });
        if (active >= targetStatus.wipLimit) {
          throw new BadRequestException({ code: 'WIP_LIMIT_EXCEEDED', message: 'Target status WIP limit reached' });
        }
      }

      const lastTask = await tx.task.findFirst({
        where: { projectId, statusId: targetStatus.id },
        orderBy: { position: 'desc' },
        select: { position: true },
      });
      const position = (lastTask?.position ?? 0) + 1000;

      const created = await tx.task.create({
        data: {
          workspaceId: project.workspaceId,
          projectId,
          key,
          title: dto.title.trim(),
          description: dto.description || '',
          type: dto.type || TaskType.TASK,
          priority: dto.priority || Priority.MEDIUM,
          statusId: targetStatus.id,
          reporterId: userId,
          parentTaskId: dto.parentTaskId ?? null,
          hierarchyDepth,
          milestoneId: dto.milestoneId ?? null,
          startDate: dto.startDate ? new Date(dto.startDate) : null,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          estimatedMinutes: dto.estimatedMinutes ?? null,
          recurrenceRule: dto.recurrenceRule ?? null,
          position,
          startedAt: targetStatus.category === StatusCategory.STARTED ? new Date() : null,
          completedAt: targetStatus.category === StatusCategory.COMPLETED ? new Date() : null,
          assignees: effectiveAssigneeIds.length
            ? { create: effectiveAssigneeIds.map((uid) => ({ userId: uid })) }
            : undefined,
          labels: labelIds.length
            ? { create: labelIds.map((labelId) => ({ labelId })) }
            : undefined,
          watchers: { create: { userId } },
        },
        include: taskReadInclude(userId, isManager),
      });

      if (effectiveAssigneeIds.length) {
        for (const assigneeId of effectiveAssigneeIds) {
          if (assigneeId !== userId) {
            await tx.notification.create({
              data: {
                workspaceId: project.workspaceId,
                recipientId: assigneeId,
                type: NotificationType.TASK_ASSIGNED,
                title: `تم تكليفك بالمهمة ${created.key}`,
                body: `تم إسناد المهمة "${created.title}" إليك في مشروع "${project.name}".`,
                entityType: 'TASK',
                entityId: `${projectId}:${created.id}`,
              },
            });
          }
        }
      }

      await tx.activityLog.create({
        data: {
          workspaceId: project.workspaceId,
          projectId,
          actorId: userId,
          entityType: 'TASK',
          entityId: created.id,
          action: 'task.created',
          metadata: { key: created.key, title: created.title },
        },
      });

      const outboxRec = await tx.outboxEvent.create({
        data: {
          eventId,
          workspaceId: project.workspaceId,
          projectId,
          taskId: created.id,
          eventType: RealtimeEventName.TASK_CREATED,
          payload: { taskId: created.id, key: created.key, title: created.title, statusId: created.statusId },
        },
      });

      return { task: created, outbox: outboxRec };
    });

    await this.queueService.enqueueOutboxEvent(outbox.id, outbox.eventId);
    return task;
  }

  async list(
    userId: string,
    projectId: string,
    query: {
      statusId?: string;
      priority?: Priority;
      type?: TaskType;
      assigneeId?: string;
      reporterId?: string;
      labelId?: string;
      overdue?: string;
      search?: string;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
      page?: number;
      limit?: number;
    },
  ) {
    const { isManager } = await this.permissions.requireProjectAccess(userId, projectId, 'project:read');
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 50));

    const where: Prisma.TaskWhereInput = {
      projectId,
      AND: visibleTasks(userId, isManager),
      ...(query.statusId ? { statusId: query.statusId } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.reporterId ? { reporterId: query.reporterId } : {}),
      ...(query.assigneeId ? { assignees: { some: { userId: query.assigneeId } } } : {}),
      ...(query.labelId ? { labels: { some: { labelId: query.labelId } } } : {}),
      ...(query.overdue === 'true'
        ? { dueDate: { lt: new Date() }, status: { category: { notIn: [StatusCategory.COMPLETED, StatusCategory.CANCELLED] } } }
        : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { key: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const allowedSort: Record<string, Prisma.TaskOrderByWithRelationInput> = {
      position: { position: query.sortOrder || 'asc' },
      dueDate: { dueDate: query.sortOrder || 'asc' },
      priority: { priority: query.sortOrder || 'desc' },
      createdAt: { createdAt: query.sortOrder || 'desc' },
      updatedAt: { updatedAt: query.sortOrder || 'desc' },
    };

    const [items, total] = await Promise.all([
      this.prisma.task.findMany({
        where,
        include: taskReadInclude(userId, isManager),
        orderBy: allowedSort[query.sortBy || 'position'] || { position: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.task.count({ where }),
    ]);

    return { items: items.map((task) => ({ ...task, canAccess: true })), total, page, limit, isManager };
  }

  async getById(userId: string, taskId: string) {
    const { isManager, isAssignee, isHelper, wsMember } = await this.permissions.requireTaskAccess(userId, taskId, 'project:read');
    const workspaceTaskScope = visibleWorkspaceTasks(userId, wsMember.role);
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      include: {
        ...taskReadInclude(userId, isManager),
        subtasks: {
          where: visibleTasks(userId, isManager),
          include: { status: true, assignees: { include: { user: { select: { id: true, displayName: true } } } } },
          orderBy: { position: 'asc' },
        },
        outgoingDependencies: {
          where: { targetTask: workspaceTaskScope },
          include: { targetTask: { select: { id: true, key: true, title: true, status: true } } },
        },
        incomingDependencies: {
          where: { sourceTask: workspaceTaskScope },
          include: { sourceTask: { select: { id: true, key: true, title: true, status: true } } },
        },
        watchers: { include: { user: { select: { id: true, displayName: true, email: true } } } },
        timeEntries: {
          include: { user: { select: { id: true, displayName: true } } },
          orderBy: { startedAt: 'desc' },
        },
      },
    });
    if (!task) throw new NotFoundException('Task not found');

    const subtaskProgress = calculateSubtaskProgress(
      task.subtasks.map((s) => ({ isCompleted: s.status.category === StatusCategory.COMPLETED })),
    );
    const actualMinutes = task.timeEntries.reduce((sum, e) => sum + e.durationMinutes, 0);
    const parentTask = task.parentTaskId
      ? await this.prisma.task.findFirst({
          where: { id: task.parentTaskId, workspaceId: task.workspaceId, ...workspaceTaskScope },
          select: TASK_LIST_INCLUDE.parentTask.select,
        })
      : null;

    return { ...task, parentTask, subtaskProgress, actualMinutes, currentUserAccess: { isManager, isAssignee, isHelper } };
  }

  async update(userId: string, taskId: string, dto: UpdateTaskDto) {
    const { task, isManager } = await this.permissions.requireTaskAccess(userId, taskId, 'task:update');
    if (dto.title !== undefined && (typeof dto.title !== 'string' || !dto.title.trim())) {
      throw new BadRequestException('A task title is required');
    }
    if (dto.milestoneId && !await this.prisma.projectMilestone.findFirst({
      where: { id: dto.milestoneId, projectId: task.projectId }, select: { id: true },
    })) {
      throw new BadRequestException('Milestone must belong to this project');
    }
    const effStart = dto.startDate !== undefined ? (dto.startDate ? new Date(dto.startDate) : null) : task.startDate;
    const effDue = dto.dueDate !== undefined ? (dto.dueDate ? new Date(dto.dueDate) : null) : task.dueDate;
    if (effStart && effDue && effStart > effDue) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: 'تاريخ البدء يجب أن يكون قبل أو مساوياً لتاريخ الاستحقاق',
      });
    }

    const eventId = uuidv4();
    const { updated, outbox } = await this.prisma.$transaction(async (tx) => {
      // Atomic optimistic concurrency check
      const res = await tx.task.updateMany({
        where: { id: taskId, version: dto.expectedVersion },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.type !== undefined ? { type: dto.type } : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
          ...(dto.milestoneId !== undefined ? { milestoneId: dto.milestoneId } : {}),
          ...(dto.startDate !== undefined ? { startDate: dto.startDate ? new Date(dto.startDate) : null } : {}),
          ...(dto.dueDate !== undefined ? { dueDate: dto.dueDate ? new Date(dto.dueDate) : null } : {}),
          ...(dto.estimatedMinutes !== undefined ? { estimatedMinutes: dto.estimatedMinutes } : {}),
          ...(dto.position !== undefined ? { position: dto.position } : {}),
          ...(dto.recurrenceRule !== undefined ? { recurrenceRule: dto.recurrenceRule } : {}),
          version: { increment: 1 },
        },
      });

      if (res.count === 0) {
        const latest = await tx.task.findUnique({ where: { id: taskId }, include: taskReadInclude(userId, isManager) });
        throw new ConflictException({
          code: 'OPTIMISTIC_CONCURRENCY_CONFLICT',
          message: 'Task was modified by another user. Refresh and reconcile before saving.',
          details: { currentVersion: latest?.version, latest },
        });
      }

      const fresh = await tx.task.findUniqueOrThrow({ where: { id: taskId }, include: taskReadInclude(userId, isManager) });
      await tx.activityLog.create({
        data: {
          workspaceId: task.workspaceId,
          projectId: task.projectId,
          actorId: userId,
          entityType: 'TASK',
          entityId: taskId,
          action: 'task.updated',
          metadata: { version: fresh.version, fields: Object.keys(dto).filter((k) => k !== 'expectedVersion') },
        },
      });

      const outboxRec = await tx.outboxEvent.create({
        data: {
          eventId,
          workspaceId: task.workspaceId,
          projectId: task.projectId,
          taskId,
          eventType: RealtimeEventName.TASK_UPDATED,
          payload: { taskId, version: fresh.version, title: fresh.title, priority: fresh.priority },
        },
      });
      return { updated: fresh, outbox: outboxRec };
    });

    await this.queueService.enqueueOutboxEvent(outbox.id, outbox.eventId);
    return updated;
  }

  async transitionStatus(userId: string, taskId: string, dto: TransitionTaskStatusDto) {
    const { task, project, isManager } = await this.permissions.requireTaskAccess(userId, taskId, 'task:update');

    const [targetStatus, allowedTransitions, workspace, currentInTarget, blockingIncoming, blockingOutgoing] =
      await Promise.all([
        this.prisma.workflowStatus.findFirst({
          where: { id: dto.statusId, workflowId: project.workflowId },
        }),
        this.prisma.workflowTransition.findMany({ where: { workflowId: project.workflowId } }),
        this.prisma.workspace.findUnique({ where: { id: project.workspaceId } }),
        this.prisma.task.count({ where: { projectId: project.id, statusId: dto.statusId, archivedAt: null } }),
        this.prisma.taskDependency.findMany({
          where: { targetTaskId: taskId, type: DependencyType.BLOCKS },
          include: { sourceTask: { include: { status: true } } },
        }),
        this.prisma.taskDependency.findMany({
          where: { sourceTaskId: taskId, type: DependencyType.IS_BLOCKED_BY },
          include: { targetTask: { include: { status: true } } },
        }),
      ]);

    if (!targetStatus) {
      throw new BadRequestException({ code: 'INVALID_STATUS', message: 'Target status does not belong to this workflow' });
    }

    const hasOpenBlockers =
      blockingIncoming.some((d) => d.sourceTask.status.category !== StatusCategory.COMPLETED) ||
      blockingOutgoing.some((d) => d.targetTask.status.category !== StatusCategory.COMPLETED);

    const check = validateWorkflowTransition({
      fromStatusId: task.statusId,
      toStatusId: targetStatus.id,
      toStatusCategory: targetStatus.category,
      toStatusWipLimit: targetStatus.wipLimit,
      currentTasksInTargetStatus: currentInTarget,
      allowedTransitions,
      hasOpenBlockingDependencies: hasOpenBlockers,
      allowBlockedInProgress: workspace?.allowBlockedInProgress ?? false,
    });

    if (!check.allowed) {
      throw new BadRequestException({ code: check.code, message: check.reason });
    }

    const eventId = uuidv4();
    const { updated, outbox } = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Project" WHERE id = ${project.id}::uuid FOR UPDATE`;
      if (task.statusId !== targetStatus.id && targetStatus.wipLimit && targetStatus.wipLimit > 0) {
        const active = await tx.task.count({ where: { projectId: project.id, statusId: targetStatus.id, archivedAt: null } });
        if (active >= targetStatus.wipLimit) {
          throw new BadRequestException({ code: 'WIP_LIMIT_EXCEEDED', message: 'Target status WIP limit reached' });
        }
      }
      const whereClause: Prisma.TaskWhereInput = {
        id: taskId,
        archivedAt: null,
        version: dto.expectedVersion ?? task.version,
      };
      const res = await tx.task.updateMany({
        where: whereClause,
        data: {
          statusId: targetStatus.id,
          ...(dto.position !== undefined ? { position: dto.position } : {}),
          ...(targetStatus.category === StatusCategory.STARTED && !task.startedAt ? { startedAt: new Date() } : {}),
          completedAt: targetStatus.category === StatusCategory.COMPLETED ? new Date() : null,
          version: { increment: 1 },
        },
      });
      if (res.count === 0) {
        throw new ConflictException({
          code: 'OPTIMISTIC_CONCURRENCY_CONFLICT',
          message: 'Task version mismatch during status change',
        });
      }

      const fresh = await tx.task.findUniqueOrThrow({ where: { id: taskId }, include: taskReadInclude(userId, isManager) });
      await tx.activityLog.create({
        data: {
          workspaceId: task.workspaceId,
          projectId: task.projectId,
          actorId: userId,
          entityType: 'TASK',
          entityId: taskId,
          action: 'task.status_changed',
          metadata: { fromStatusId: task.statusId, toStatusId: targetStatus.id, toStatusName: targetStatus.name },
        },
      });

      const actor = await tx.user.findUnique({ where: { id: userId }, select: { displayName: true } });
      const actorName = actor?.displayName || 'أحد الأعضاء';
      const notifiedIds = new Set<string>();

      // If task was marked COMPLETED, immediately notify Project Owner, Project Manager & Workspace Owners for review!
      if (targetStatus.category === StatusCategory.COMPLETED) {
        const wsOwners = await tx.workspaceMember.findMany({
          where: { workspaceId: task.workspaceId, role: 'OWNER' },
          select: { userId: true },
        });
        const reviewerIds = new Set<string>([
          project.ownerId,
          ...(project.managerId ? [project.managerId] : []),
          ...wsOwners.map((o) => o.userId),
        ]);
        reviewerIds.delete(userId);

        const reviewers = await tx.workspaceMember.findMany({
          where: { AND: [taskMembersWithAccess(project, taskId), { userId: { in: [...reviewerIds] } }] },
          select: { userId: true },
        });
        for (const { userId: revId } of reviewers) {
          notifiedIds.add(revId);
          await tx.notification.create({
            data: {
              workspaceId: task.workspaceId,
              recipientId: revId,
              type: NotificationType.TASK_STATUS_CHANGED,
              title: `أنجز ${actorName} المهمة ${task.key} — بانتظار المراجعة`,
              body: `قام العضو ${actorName} بإكمال المهمة "${task.title}" في مشروع "${project.name}". يرجى المراجعة والاعتماد.`,
              entityType: 'TASK',
              entityId: `${project.id}:${taskId}`,
            },
          });
        }
      }

      const watchers = await tx.workspaceMember.findMany({
        where: { AND: [taskMembersWithAccess(project, taskId), { user: { watchedTasks: { some: { taskId } } } }] },
        select: { userId: true },
      });
      for (const w of watchers) {
        if (w.userId !== userId && !notifiedIds.has(w.userId)) {
          notifiedIds.add(w.userId);
          await tx.notification.create({
            data: {
              workspaceId: task.workspaceId,
              recipientId: w.userId,
              type: NotificationType.TASK_STATUS_CHANGED,
              title: `تم تحديث حالة ${task.key} إلى ${targetStatus.name}`,
              body: `قام ${actorName} بنقل المهمة "${task.title}" إلى ${targetStatus.name}.`,
              entityType: 'TASK',
              entityId: `${project.id}:${taskId}`,
            },
          });
        }
      }

      const outboxRec = await tx.outboxEvent.create({
        data: {
          eventId,
          workspaceId: task.workspaceId,
          projectId: task.projectId,
          taskId,
          eventType: RealtimeEventName.TASK_STATUS_CHANGED,
          payload: { taskId, statusId: targetStatus.id, position: fresh.position, version: fresh.version },
        },
      });
      return { updated: fresh, outbox: outboxRec };
    });

    await this.queueService.enqueueOutboxEvent(outbox.id, outbox.eventId);
    if (targetStatus.category === StatusCategory.COMPLETED) {
      if (project.ownerId !== userId) {
        this.realtime.emitToUser(project.ownerId, 'notification.created');
      }
      if (project.managerId && project.managerId !== userId && project.managerId !== project.ownerId) {
        this.realtime.emitToUser(project.managerId, 'notification.created');
      }
    }
    return updated;
  }

  async setAssignees(userId: string, taskId: string, assigneeIds: string[]) {
    const { task, project, isManager } = await this.permissions.requireTaskAccess(userId, taskId, 'task:update');
    assigneeIds = [...new Set(assigneeIds)];
    if (!isManager) {
      throw new ForbiddenException({ code: 'MANAGER_ONLY', message: 'Only the project manager or workspace admin can assign task owners.' });
    }
    if (assigneeIds.length > 0) {
      const valid = await this.prisma.workspaceMember.count({
        where: { ...projectMembersWithAccess(project), userId: { in: assigneeIds } },
      });
      if (valid !== assigneeIds.length) {
        throw new BadRequestException('All assignees must have access to this project');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.taskAssignee.deleteMany({ where: { taskId } });
      if (assigneeIds.length > 0) {
        await tx.taskAssignee.createMany({
          data: assigneeIds.map((uid) => ({ taskId, userId: uid })),
          skipDuplicates: true,
        });
        for (const uid of assigneeIds) {
          if (uid !== userId) {
            await tx.notification.create({
              data: {
                workspaceId: task.workspaceId,
                recipientId: uid,
                type: NotificationType.TASK_ASSIGNED,
                title: `تم تكليفك بالمهمة ${task.key}`,
                body: `تم إسناد المهمة "${task.title}" إليك.`,
                entityType: 'TASK',
                entityId: `${task.projectId}:${taskId}`,
              },
            });
          }
        }
      }
      return tx.task.findUnique({ where: { id: taskId }, include: TASK_LIST_INCLUDE });
    });
  }



  async setLabels(userId: string, taskId: string, labelIds: string[]) {
    const { task } = await this.permissions.requireTaskAccess(userId, taskId, 'task:update');
    const uniqueIds = [...new Set(labelIds)];
    if (uniqueIds.length > 0) {
      const valid = await this.prisma.label.count({
        where: { workspaceId: task.workspaceId, id: { in: uniqueIds } },
      });
      if (valid !== uniqueIds.length) {
        throw new BadRequestException('Invalid label for this workspace');
      }
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.taskLabel.deleteMany({ where: { taskId } });
      if (uniqueIds.length > 0) {
        await tx.taskLabel.createMany({
          data: uniqueIds.map((labelId) => ({ taskId, labelId })),
          skipDuplicates: true,
        });
      }
      return tx.task.findUnique({ where: { id: taskId }, include: TASK_LIST_INCLUDE });
    });
  }

  async addHelper(userId: string, taskId: string, helperUserId: string) {
    const { task, project, isManager, isAssignee } = await this.permissions.requireTaskAccess(userId, taskId, 'project:read');
    if (!isManager && !isAssignee) {
      throw new ForbiddenException({
        code: 'HELPER_GRANT_FORBIDDEN',
        message: 'Only the assigned task owner or project manager can authorize a helper.',
      });
    }
    const validMember = await this.prisma.workspaceMember.findFirst({
      where: { ...projectMembersWithAccess(project), userId: helperUserId },
    });
    if (!validMember) {
      throw new BadRequestException('Helper must have access to this project');
    }
    await this.prisma.taskHelper.upsert({
      where: { taskId_userId: { taskId, userId: helperUserId } },
      create: { taskId, userId: helperUserId, grantedById: userId },
      update: { grantedById: userId },
    });
    if (helperUserId !== userId) {
      await this.prisma.notification.create({
        data: {
          workspaceId: task.workspaceId,
          recipientId: helperUserId,
          type: NotificationType.TASK_ASSIGNED,
          title: `تم منحك إذن مساعدة في المهمة ${task.key}`,
          body: `سُمح لك بالمشاركة والمساعدة في المهمة "${task.title}".`,
          entityType: 'TASK',
          entityId: `${task.projectId}:${taskId}`,
        },
      });
    }
    await this.prisma.activityLog.create({
      data: {
        workspaceId: task.workspaceId,
        projectId: task.projectId,
        actorId: userId,
        entityType: 'TASK',
        entityId: taskId,
        action: 'task.helper_added',
        metadata: { helperUserId },
      },
    });
    return this.prisma.task.findUnique({ where: { id: taskId }, include: taskReadInclude(userId, isManager) });
  }

  async removeHelper(userId: string, taskId: string, helperUserId: string) {
    const { task, isManager, isAssignee } = await this.permissions.requireTaskAccess(userId, taskId, 'project:read');
    if (!isManager && !isAssignee) {
      throw new ForbiddenException({
        code: 'HELPER_REVOKE_FORBIDDEN',
        message: 'Only the assigned task owner or project manager can revoke helper access.',
      });
    }
    await this.prisma.taskHelper.deleteMany({ where: { taskId, userId: helperUserId } });
    await this.prisma.activityLog.create({
      data: {
        workspaceId: task.workspaceId,
        projectId: task.projectId,
        actorId: userId,
        entityType: 'TASK',
        entityId: taskId,
        action: 'task.helper_removed',
        metadata: { helperUserId },
      },
    });
    return { removed: true };
  }

  async addDependency(userId: string, taskId: string, dto: AddDependencyDto) {
    const { task } = await this.permissions.requireTaskAccess(userId, taskId, 'task:update');
    const { task: target } = await this.permissions.requireTaskAccess(userId, dto.targetTaskId, 'project:read');
    if (target.archivedAt || target.workspaceId !== task.workspaceId) {
      throw new BadRequestException('Target task must exist in the same workspace');
    }

    const existingEdges = await this.prisma.taskDependency.findMany({
      where: { sourceTask: { workspaceId: task.workspaceId } },
      select: { sourceTaskId: true, targetTaskId: true, type: true },
    });

    if (
      wouldCreateBlockingCycle(existingEdges, {
        sourceTaskId: taskId,
        targetTaskId: dto.targetTaskId,
        type: dto.type,
      })
    ) {
      throw new BadRequestException({
        code: 'DEPENDENCY_CYCLE_DETECTED',
        message: 'Adding this blocking dependency would create a circular dependency cycle',
      });
    }

    try {
      return await this.prisma.taskDependency.create({
        data: { sourceTaskId: taskId, targetTaskId: dto.targetTaskId, type: dto.type },
        include: { targetTask: { select: { id: true, key: true, title: true } } },
      });
    } catch {
      throw new ConflictException('Dependency already exists');
    }
  }

  async removeDependency(userId: string, taskId: string, dependencyId: string) {
    await this.permissions.requireTaskAccess(userId, taskId, 'task:update');
    await this.prisma.taskDependency.deleteMany({
      where: { id: dependencyId, OR: [{ sourceTaskId: taskId }, { targetTaskId: taskId }] },
    });
    return { removed: true };
  }

  async deleteTask(userId: string, taskId: string) {
    const { task } = await this.permissions.requireTaskAccess(userId, taskId, 'task:delete');
    const outbox = await this.prisma.$transaction(async (tx) => {
      const archived = await tx.task.updateMany({ where: { id: taskId, archivedAt: null }, data: { archivedAt: new Date(), version: { increment: 1 } } });
      if (!archived.count) return null;
      await tx.activityLog.create({
        data: {
          workspaceId: task.workspaceId,
          projectId: task.projectId,
          actorId: userId,
          entityType: 'TASK',
          entityId: taskId,
          action: 'task.archived',
          metadata: { key: task.key },
        },
      });
      return tx.outboxEvent.create({
        data: {
          eventId: uuidv4(), workspaceId: task.workspaceId, projectId: task.projectId,
          taskId, eventType: RealtimeEventName.TASK_DELETED, payload: { taskId },
        },
      });
    });
    if (outbox) await this.queueService.enqueueOutboxEvent(outbox.id, outbox.eventId);
    return { archived: true };
  }

  async bulkAction(userId: string, projectId: string, dto: BulkTaskActionDto) {
    await this.permissions.requireProjectAccess(userId, projectId, 'task:update');
    const selected = await this.prisma.task.findMany({
      where: { projectId, id: { in: dto.taskIds }, archivedAt: null }, select: { id: true, version: true },
    });
    const versions = new Map(selected.map((task) => [task.id, task.version]));
    const results: Array<{ taskId: string; ok: boolean; error?: string }> = [];
    for (const id of new Set(dto.taskIds)) {
      try {
        const version = versions.get(id);
        if (version === undefined) throw new NotFoundException('Task not found in this project');
        if (dto.archive) {
          await this.deleteTask(userId, id);
        } else if (dto.statusId) {
          await this.transitionStatus(userId, id, { statusId: dto.statusId, expectedVersion: version });
        } else if (dto.priority) {
          await this.update(userId, id, { expectedVersion: version, priority: dto.priority });
        }
        results.push({ taskId: id, ok: true });
      } catch (err) {
        results.push({ taskId: id, ok: false, error: (err as Error).message });
      }
    }
    return { results };
  }

  async getBoardView(userId: string, projectId: string) {
    const { project, isManager } = await this.permissions.requireProjectAccess(userId, projectId, 'project:read');
    const [statuses, tasks] = await Promise.all([
      this.prisma.workflowStatus.findMany({
        where: { workflowId: project.workflowId },
        orderBy: { position: 'asc' },
      }),
      this.prisma.task.findMany({
        where: { projectId, ...visibleTasks(userId, isManager) },
        include: taskReadInclude(userId, isManager),
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);

    const tasksByStatus = new Map<string, Array<(typeof tasks)[number] & { canAccess: boolean }>>();
    for (const task of tasks) {
      const column = tasksByStatus.get(task.statusId) ?? [];
      column.push({ ...task, canAccess: true });
      tasksByStatus.set(task.statusId, column);
    }
    return {
      projectId,
      isManager,
      columns: statuses.map((s) => ({
        status: s,
        tasks: tasksByStatus.get(s.id) ?? [],
      })),
    };
  }

  async getCalendarView(userId: string, projectId: string, from?: string, to?: string) {
    const { isManager } = await this.permissions.requireProjectAccess(userId, projectId, 'project:read');
    const where: Prisma.TaskWhereInput = {
      projectId,
      ...visibleTasks(userId, isManager),
      dueDate: {
        not: null,
        ...(from ? { gte: new Date(from) } : {}),
        ...(to ? { lte: new Date(to) } : {}),
      },
    };
    const [tasks, milestones] = await Promise.all([
      this.prisma.task.findMany({ where, include: taskReadInclude(userId, isManager), orderBy: { dueDate: 'asc' } }),
      this.prisma.projectMilestone.findMany({ where: { projectId, dueDate: { not: null } }, orderBy: { dueDate: 'asc' } }),
    ]);
    return { tasks: tasks.map((task) => ({ ...task, canAccess: true })), milestones };
  }

  async getTimelineView(userId: string, projectId: string) {
    const { isManager, wsMember } = await this.permissions.requireProjectAccess(userId, projectId, 'project:read');
    const scope = { projectId, ...visibleTasks(userId, isManager) };
    const [tasks, milestones, dependencies] = await Promise.all([
      this.prisma.task.findMany({
        where: scope,
        include: taskReadInclude(userId, isManager),
        orderBy: [{ startDate: 'asc' }, { dueDate: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.projectMilestone.findMany({ where: { projectId }, orderBy: { dueDate: 'asc' } }),
      this.prisma.taskDependency.findMany({
        where: { sourceTask: scope, targetTask: visibleWorkspaceTasks(userId, wsMember.role) },
      }),
    ]);
    return { tasks: tasks.map((task) => ({ ...task, canAccess: true })), milestones, dependencies };
  }

  async getTaskActivity(userId: string, taskId: string) {
    await this.permissions.requireTaskAccess(userId, taskId, 'project:read');
    return this.prisma.activityLog.findMany({
      where: { entityType: 'TASK', entityId: taskId },
      include: { actor: { select: { id: true, displayName: true, email: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }
}

@ApiTags('Tasks & Views')
@ApiBearerAuth()
@Controller()
export class TasksController {
  constructor(private readonly service: TasksService) {}

  @Post('projects/:projectId/tasks')
  create(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string, @Body() dto: CreateTaskDto) {
    return this.service.create(user.id, projectId, dto);
  }

  @Get('projects/:projectId/tasks')
  list(
    @CurrentUser() user: AuthUser,
    @Param('projectId') projectId: string,
    @Query('statusId') statusId?: string,
    @Query('priority') priority?: Priority,
    @Query('type') type?: TaskType,
    @Query('assigneeId') assigneeId?: string,
    @Query('reporterId') reporterId?: string,
    @Query('labelId') labelId?: string,
    @Query('overdue') overdue?: string,
    @Query('search') search?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: 'asc' | 'desc',
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.list(user.id, projectId, {
      statusId,
      priority,
      type,
      assigneeId,
      reporterId,
      labelId,
      overdue,
      search,
      sortBy,
      sortOrder,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 50,
    });
  }

  @Post('projects/:projectId/tasks/bulk')
  bulk(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string, @Body() dto: BulkTaskActionDto) {
    return this.service.bulkAction(user.id, projectId, dto);
  }

  @Get('projects/:projectId/board')
  board(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string) {
    return this.service.getBoardView(user.id, projectId);
  }

  @Get('projects/:projectId/calendar')
  calendar(
    @CurrentUser() user: AuthUser,
    @Param('projectId') projectId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.service.getCalendarView(user.id, projectId, from, to);
  }

  @Get('projects/:projectId/timeline')
  timeline(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string) {
    return this.service.getTimelineView(user.id, projectId);
  }

  @Get('tasks/:taskId')
  get(@CurrentUser() user: AuthUser, @Param('taskId') taskId: string) {
    return this.service.getById(user.id, taskId);
  }

  @Patch('tasks/:taskId')
  update(@CurrentUser() user: AuthUser, @Param('taskId') taskId: string, @Body() dto: UpdateTaskDto) {
    return this.service.update(user.id, taskId, dto);
  }

  @Patch('tasks/:taskId/status')
  transitionStatus(
    @CurrentUser() user: AuthUser,
    @Param('taskId') taskId: string,
    @Body() dto: TransitionTaskStatusDto,
  ) {
    return this.service.transitionStatus(user.id, taskId, dto);
  }

  @Patch('tasks/:taskId/assignees')
  setAssignees(@CurrentUser() user: AuthUser, @Param('taskId') taskId: string, @Body() dto: SetAssigneesDto) {
    return this.service.setAssignees(user.id, taskId, dto.assigneeIds);
  }


  @Patch('tasks/:taskId/labels')
  setLabels(@CurrentUser() user: AuthUser, @Param('taskId') taskId: string, @Body() dto: SetLabelsDto) {
    return this.service.setLabels(user.id, taskId, dto.labelIds);
  }

  @Post('tasks/:taskId/helpers')
  addHelper(@CurrentUser() user: AuthUser, @Param('taskId') taskId: string, @Body() dto: AddHelperDto) {
    return this.service.addHelper(user.id, taskId, dto.userId);
  }

  @Delete('tasks/:taskId/helpers/:helperUserId')
  removeHelper(
    @CurrentUser() user: AuthUser,
    @Param('taskId') taskId: string,
    @Param('helperUserId') helperUserId: string,
  ) {
    return this.service.removeHelper(user.id, taskId, helperUserId);
  }

  @Post('tasks/:taskId/dependencies')
  addDependency(@CurrentUser() user: AuthUser, @Param('taskId') taskId: string, @Body() dto: AddDependencyDto) {
    return this.service.addDependency(user.id, taskId, dto);
  }

  @Delete('tasks/:taskId/dependencies/:dependencyId')
  removeDependency(
    @CurrentUser() user: AuthUser,
    @Param('taskId') taskId: string,
    @Param('dependencyId') dependencyId: string,
  ) {
    return this.service.removeDependency(user.id, taskId, dependencyId);
  }

  @Delete('tasks/:taskId')
  remove(@CurrentUser() user: AuthUser, @Param('taskId') taskId: string) {
    return this.service.deleteTask(user.id, taskId);
  }

  @Get('tasks/:taskId/activity')
  activity(@CurrentUser() user: AuthUser, @Param('taskId') taskId: string) {
    return this.service.getTaskActivity(user.id, taskId);
  }
}

@Module({
  imports: [RealtimeModule],
  controllers: [TasksController],
  providers: [TasksService],
  exports: [TasksService],
})
export class TasksModule {}
