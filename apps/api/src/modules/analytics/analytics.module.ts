import { Controller, ForbiddenException, Get, Header, Injectable, Module, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ProjectRole, StatusCategory } from '@prisma/client';
import { AuthUser, CurrentUser } from '../../common/decorators/auth.decorator';
import { PrismaService } from '../../common/prisma/prisma.module';
import { assignedOrHelper, PermissionsService, visibleProjects, visibleTasks, visibleWorkspaceTasks, workspaceAdmin } from '../permissions/permissions.module';

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
  ) {}

  private buildMetricsFromTasks(params: {
    tasks: Array<{
      id: string;
      key: string;
      title: string;
      priority: string;
      dueDate: Date | null;
      estimatedMinutes: number | null;
      createdAt: Date;
      startedAt: Date | null;
      completedAt: Date | null;
      statusId: string;
      status: { name: string; slug: string; color: string; category: StatusCategory };
      assignees: Array<{ userId: string; user: { id: string; displayName: string } }>;
    }>;
    actualMinutes: number;
    milestonesTotal: number;
    milestonesCompleted: number;
    includeWorkload: boolean;
  }) {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const { tasks, actualMinutes, milestonesTotal, milestonesCompleted, includeWorkload } = params;

    const totalTasks = tasks.length;
    const completedTasks = tasks.filter((t) => t.status.category === StatusCategory.COMPLETED).length;
    const inProgressTasks = tasks.filter((t) => t.status.category === StatusCategory.STARTED).length;
    const overdueTasks = tasks.filter(
      (t) =>
        t.dueDate &&
        t.dueDate < now &&
        t.status.category !== StatusCategory.COMPLETED &&
        t.status.category !== StatusCategory.CANCELLED,
    ).length;

    const completionRate = totalTasks > 0 ? Number(((completedTasks / totalTasks) * 100).toFixed(1)) : 0;

    const byPriority: Record<string, number> = { LOW: 0, MEDIUM: 0, HIGH: 0, URGENT: 0 };
    const byStatusMap = new Map<string, { statusId: string; name: string; slug: string; color: string; count: number }>();
    const workloadMap = new Map<string, { userId: string; displayName: string; total: number; completed: number }>();

    let estimatedMinutesTotal = 0;
    const cycleTimesHours: number[] = [];
    let completedLast30Days = 0;

    for (const t of tasks) {
      byPriority[t.priority] = (byPriority[t.priority] || 0) + 1;

      const sEntry = byStatusMap.get(t.statusId) || {
        statusId: t.statusId,
        name: t.status.name,
        slug: t.status.slug,
        color: t.status.color,
        count: 0,
      };
      sEntry.count += 1;
      byStatusMap.set(t.statusId, sEntry);

      if (t.estimatedMinutes) estimatedMinutesTotal += t.estimatedMinutes;

      if (t.completedAt) {
        if (t.completedAt >= thirtyDaysAgo) completedLast30Days += 1;
        const startRef = t.startedAt || t.createdAt;
        const diffHours = Math.max(0, (t.completedAt.getTime() - startRef.getTime()) / (1000 * 60 * 60));
        cycleTimesHours.push(diffHours);
      }

      if (includeWorkload) {
        for (const a of t.assignees) {
          const w = workloadMap.get(a.userId) || {
            userId: a.userId,
            displayName: a.user.displayName,
            total: 0,
            completed: 0,
          };
          w.total += 1;
          if (t.status.category === StatusCategory.COMPLETED) w.completed += 1;
          workloadMap.set(a.userId, w);
        }
      }
    }

    const avgCycleTimeHours =
      cycleTimesHours.length > 0
        ? Number((cycleTimesHours.reduce((a, b) => a + b, 0) / cycleTimesHours.length).toFixed(1))
        : 0;

    return {
      summary: {
        totalTasks,
        completedTasks,
        inProgressTasks,
        overdueTasks,
        completionRate,
        throughputLast30Days: completedLast30Days,
        averageCycleTimeHours: avgCycleTimeHours,
        estimatedMinutes: estimatedMinutesTotal,
        actualMinutes,
        milestonesTotal,
        milestonesCompleted,
      },
      tasksByPriority: byPriority,
      tasksByStatus: [...byStatusMap.values()],
      workloadByMember: includeWorkload ? [...workloadMap.values()] : [],
      myTasks: tasks.slice(0, 30).map((t) => ({
        id: t.id,
        key: t.key,
        title: t.title,
        priority: t.priority,
        dueDate: t.dueDate,
        estimatedMinutes: t.estimatedMinutes,
        status: t.status,
      })),
    };
  }

  async getProjectReport(userId: string, projectId: string, mineOnly = false) {
    const { isManager, projectMember } = await this.permissions.requireProjectAccess(userId, projectId, 'project:read');

    // Guests cannot view project analytics reports
    if (!isManager && projectMember?.role === ProjectRole.GUEST) {
      throw new ForbiddenException({
        code: 'INSUFFICIENT_PROJECT_PERMISSIONS',
        message: 'Guests are not authorized to view project reports',
      });
    }

    const personalScope = !isManager || mineOnly;

    const taskWhere = { projectId, ...visibleTasks(userId, !personalScope) };

    const [tasks, milestones, timeAgg] = await Promise.all([
      this.prisma.task.findMany({
        where: taskWhere,
        include: {
          status: true,
          assignees: { include: { user: { select: { id: true, displayName: true } } } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.projectMilestone.findMany({ where: { projectId } }),
      this.prisma.taskTimeEntry.aggregate({
        where: {
          task: taskWhere,
          ...(personalScope ? { userId } : {}),
        },
        _sum: { durationMinutes: true },
      }),
    ]);

    const completedMilestones = milestones.filter((m) => m.completedAt !== null).length;
    const metrics = this.buildMetricsFromTasks({
      tasks,
      actualMinutes: timeAgg._sum.durationMinutes || 0,
      milestonesTotal: milestones.length,
      milestonesCompleted: completedMilestones,
      includeWorkload: !personalScope,
    });

    return {
      projectId,
      scope: personalScope ? 'PERSONAL' : 'TEAM',
      canToggleTeamScope: isManager,
      generatedAt: new Date().toISOString(),
      ...metrics,
    };
  }

  async getWorkspaceAnalytics(userId: string, workspaceId: string, mineOnly = false) {
    const member = await this.permissions.requireWorkspaceAccess(userId, workspaceId, 'workspace:read');
    const isAdmin = workspaceAdmin(member.role);
    const personalScope = !isAdmin || mineOnly;

    const now = new Date();
    const taskWhere = {
      workspaceId,
      AND: [visibleWorkspaceTasks(userId, member.role), ...(personalScope ? [assignedOrHelper(userId)] : [])],
    };

    const [projectsCount, membersCount, tasks, recentActivityCount, timeAgg] = await Promise.all([
      personalScope
        ? this.prisma.project.count({
            where: {
              workspaceId,
              AND: visibleProjects(userId, member.role),
              OR: [{ ownerId: userId }, { managerId: userId }, { members: { some: { userId } } }],
            },
          })
        : this.prisma.project.count({ where: { workspaceId } }),
      this.prisma.workspaceMember.count({ where: { workspaceId } }),
      this.prisma.task.findMany({
        where: taskWhere,
        include: {
          status: true,
          assignees: { include: { user: { select: { id: true, displayName: true } } } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.activityLog.count({
        where: {
          workspaceId,
          ...(personalScope ? { actorId: userId } : {}),
          createdAt: { gte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) },
        },
      }),
      this.prisma.taskTimeEntry.aggregate({
        where: {
          task: taskWhere,
          ...(personalScope ? { userId } : {}),
        },
        _sum: { durationMinutes: true },
      }),
    ]);

    const metrics = this.buildMetricsFromTasks({
      tasks,
      actualMinutes: timeAgg._sum.durationMinutes || 0,
      milestonesTotal: 0,
      milestonesCompleted: 0,
      includeWorkload: !personalScope,
    });

    return {
      workspaceId,
      scope: personalScope ? 'PERSONAL' : 'TEAM',
      canToggleTeamScope: isAdmin,
      generatedAt: now.toISOString(),
      summary: {
        ...metrics.summary,
        projectsCount,
        membersCount,
        activityLast7Days: recentActivityCount,
      },
      tasksByPriority: metrics.tasksByPriority,
      tasksByStatus: metrics.tasksByStatus,
      workloadByMember: metrics.workloadByMember,
      myTasks: metrics.myTasks,
    };
  }

  async exportProjectTasksCsv(userId: string, projectId: string): Promise<string> {
    const { isManager, projectMember } = await this.permissions.requireProjectAccess(userId, projectId, 'project:read');
    if (!isManager && projectMember?.role === ProjectRole.GUEST) {
      throw new ForbiddenException('Guests cannot export project tasks');
    }
    const tasks = await this.prisma.task.findMany({
      where: {
        projectId,
        ...visibleTasks(userId, isManager),
      },
      include: {
        status: true,
        assignees: { include: { user: { select: { displayName: true } } } },
      },
      orderBy: { createdAt: 'asc' },
    });

    const escape = (value: unknown) => {
      const text = String(value ?? '');
      const safeText = /^[\u0000-\u0020]*[=+@-]|^[\t\r\n]/.test(text) ? `'${text}` : text;
      return `"${safeText.replace(/"/g, '""')}"`;
    };
    const header = ['Key', 'Title', 'Type', 'Status', 'Priority', 'Assignees', 'DueDate', 'EstimatedMinutes'].join(',');
    const rows = tasks.map((t) =>
      [
        escape(t.key),
        escape(t.title),
        escape(t.type),
        escape(t.status.name),
        escape(t.priority),
        escape(t.assignees.map((a) => a.user.displayName).join('; ')),
        escape(t.dueDate ? t.dueDate.toISOString() : ''),
        escape(t.estimatedMinutes ?? ''),
      ].join(','),
    );
    return [header, ...rows].join('\n');
  }
}

@ApiTags('Analytics & Reports')
@ApiBearerAuth()
@Controller()
export class AnalyticsController {
  constructor(private readonly service: AnalyticsService) {}

  @Get('projects/:projectId/reports')
  projectReport(
    @CurrentUser() user: AuthUser,
    @Param('projectId') projectId: string,
    @Query('mineOnly') mineOnly?: string,
  ) {
    return this.service.getProjectReport(user.id, projectId, mineOnly === 'true');
  }

  @Get('projects/:projectId/reports/export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="project-tasks.csv"')
  exportCsv(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string) {
    return this.service.exportProjectTasksCsv(user.id, projectId);
  }

  @Get('workspaces/:workspaceId/analytics')
  workspaceAnalytics(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId') workspaceId: string,
    @Query('mineOnly') mineOnly?: string,
  ) {
    return this.service.getWorkspaceAnalytics(user.id, workspaceId, mineOnly === 'true');
  }

  @Get('workspaces/:workspaceId/reports')
  workspaceReports(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId') workspaceId: string,
    @Query('mineOnly') mineOnly?: string,
  ) {
    return this.service.getWorkspaceAnalytics(user.id, workspaceId, mineOnly === 'true');
  }
}

@Module({
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
