import { ForbiddenException, Global, Injectable, Module, NotFoundException } from '@nestjs/common';
import { Prisma, ProjectRole, ProjectVisibility, WorkspaceRole } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.module';

export type WorkspaceAction =
  | 'workspace:read'
  | 'workspace:update'
  | 'workspace:delete'
  | 'workspace:manage_members'
  | 'workspace:invite'
  | 'workspace:create_project'
  | 'workspace:manage_labels';

export type ProjectAction =
  | 'project:read'
  | 'project:manage'
  | 'project:manage_members'
  | 'project:manage_workflow'
  | 'project:view_reports'
  | 'task:create'
  | 'task:update'
  | 'task:delete'
  | 'comment:create'
  | 'attachment:upload'
  | 'time:log';

export function workspaceAdmin(role: WorkspaceRole): boolean {
  return role === WorkspaceRole.OWNER || role === WorkspaceRole.ADMIN;
}

export function visibleProjects(userId: string, role: WorkspaceRole): Prisma.ProjectWhereInput {
  if (workspaceAdmin(role)) return {};
  return { OR: [{ visibility: ProjectVisibility.WORKSPACE }, { members: { some: { userId } } }] };
}

export function assignedOrHelper(userId: string): Prisma.TaskWhereInput {
  return { OR: [{ assignees: { some: { userId } } }, { helpers: { some: { userId } } }] };
}

export function visibleTasks(userId: string, isManager: boolean): Prisma.TaskWhereInput {
  return { archivedAt: null, ...(isManager ? {} : assignedOrHelper(userId)) };
}

export function visibleWorkspaceTasks(userId: string, role: WorkspaceRole): Prisma.TaskWhereInput {
  if (workspaceAdmin(role)) return { archivedAt: null };
  return {
    archivedAt: null,
    project: visibleProjects(userId, role),
    OR: [{ project: { members: { some: { userId, role: ProjectRole.PROJECT_MANAGER } } } }, assignedOrHelper(userId)],
  };
}

export function projectMembersWithAccess(project: { id: string; workspaceId: string; visibility: ProjectVisibility }): Prisma.WorkspaceMemberWhereInput {
  return {
    workspaceId: project.workspaceId,
    ...(project.visibility === ProjectVisibility.PRIVATE ? {
      OR: [
        { role: { in: [WorkspaceRole.OWNER, WorkspaceRole.ADMIN] } },
        { user: { projectMemberships: { some: { projectId: project.id } } } },
      ],
    } : {}),
  };
}

export function taskMembersWithAccess(
  project: { id: string; workspaceId: string; visibility: ProjectVisibility }, taskId: string,
): Prisma.WorkspaceMemberWhereInput {
  return {
    AND: projectMembersWithAccess(project),
    OR: [
      { role: { in: [WorkspaceRole.OWNER, WorkspaceRole.ADMIN] } },
      { user: { projectMemberships: { some: { projectId: project.id, role: ProjectRole.PROJECT_MANAGER } } } },
      { user: { assignedTasks: { some: { taskId } } } },
      { user: { helpedTasks: { some: { taskId } } } },
    ],
  };
}

export function evaluateWorkspacePermission(role: WorkspaceRole, action: WorkspaceAction): boolean {
  switch (action) {
    case 'workspace:read':
      return true;
    case 'workspace:delete':
      return role === WorkspaceRole.OWNER;
    case 'workspace:update':
    case 'workspace:manage_members':
    case 'workspace:invite':
    case 'workspace:create_project':
    case 'workspace:manage_labels':
      return workspaceAdmin(role);
    default:
      return false;
  }
}

export function evaluateProjectPermission(params: {
  workspaceRole: WorkspaceRole;
  projectRole: ProjectRole | null;
  visibility: ProjectVisibility;
  action: ProjectAction;
}): boolean {
  const { workspaceRole, projectRole, visibility, action } = params;
  const isWorkspaceAdmin = workspaceAdmin(workspaceRole);

  if (isWorkspaceAdmin) {
    return true;
  }

  // Non-admin in a PRIVATE project requires explicit ProjectMember record
  if (visibility === ProjectVisibility.PRIVATE && !projectRole) {
    return false;
  }

  // Effective project role for workspace members on WORKSPACE-visible projects
  const effectiveRole: ProjectRole = projectRole ?? ProjectRole.PROJECT_MEMBER;

  switch (action) {
    case 'project:read':
      return true;
    case 'project:manage':
    case 'project:manage_members':
    case 'project:manage_workflow':
    case 'project:view_reports':
    case 'task:delete':
      return effectiveRole === ProjectRole.PROJECT_MANAGER;
    case 'task:create':
    case 'task:update':
    case 'attachment:upload':
    case 'time:log':
      return effectiveRole === ProjectRole.PROJECT_MANAGER || effectiveRole === ProjectRole.PROJECT_MEMBER;
    case 'comment:create':
      return (
        effectiveRole === ProjectRole.PROJECT_MANAGER ||
        effectiveRole === ProjectRole.PROJECT_MEMBER ||
        effectiveRole === ProjectRole.GUEST
      );
    default:
      return false;
  }
}

@Injectable()
export class PermissionsService {
  constructor(private readonly prisma: PrismaService) {}

  async requireWorkspaceAccess(userId: string, workspaceId: string, action: WorkspaceAction) {
    const member = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
    if (!member) {
      throw new ForbiddenException({
        code: 'WORKSPACE_ACCESS_DENIED',
        message: 'You do not have access to this workspace',
      });
    }
    if (!evaluateWorkspacePermission(member.role, action)) {
      throw new ForbiddenException({
        code: 'INSUFFICIENT_WORKSPACE_PERMISSIONS',
        message: `Your role (${member.role}) is not authorized for ${action}`,
      });
    }
    return member;
  }

  async requireProjectAccess(userId: string, projectId: string, action: ProjectAction) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: {
        members: { where: { userId } },
      },
    });
    if (!project) {
      throw new NotFoundException({ code: 'PROJECT_NOT_FOUND', message: 'Project not found' });
    }

    const wsMember = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: project.workspaceId, userId } },
    });
    if (!wsMember) {
      throw new ForbiddenException({
        code: 'CROSS_TENANT_ACCESS_DENIED',
        message: 'You do not belong to the workspace owning this project',
      });
    }

    const projectMember = project.members[0] ?? null;
    const allowed = evaluateProjectPermission({
      workspaceRole: wsMember.role,
      projectRole: projectMember?.role ?? null,
      visibility: project.visibility,
      action,
    });
    if (!allowed) {
      throw new ForbiddenException({
        code: 'INSUFFICIENT_PROJECT_PERMISSIONS',
        message: `Not authorized to perform ${action} on this project`,
      });
    }

    const isManager =
      workspaceAdmin(wsMember.role) ||
      projectMember?.role === ProjectRole.PROJECT_MANAGER;

    return { project, wsMember, projectMember, isManager };
  }

  /**
   * Enforces strict task-level access control:
   * Only Project Managers / Workspace Owners & Admins, assigned task owners (TaskAssignee),
   * or helpers explicitly authorized by the task owner (TaskHelper) can access the task.
   */
  async requireTaskAccess(userId: string, taskId: string, action: ProjectAction) {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      include: {
        status: true,
        assignees: { select: { userId: true } },
        helpers: { select: { userId: true } },
      },
    });
    if (!task || task.archivedAt) {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });
    }
    const access = await this.requireProjectAccess(userId, task.projectId, action);

    const isAssignee = task.assignees.some((a) => a.userId === userId);
    const isHelper = task.helpers.some((h) => h.userId === userId);

    if (!access.isManager && !isAssignee && !isHelper) {
      throw new ForbiddenException({
        code: 'TASK_ACCESS_RESTRICTED',
        message: 'Only the project manager, assigned task owner, or an authorized helper can access this task.',
      });
    }

    return { task, ...access, isAssignee, isHelper };
  }
}

@Global()
@Module({
  providers: [PermissionsService],
  exports: [PermissionsService],
})
export class PermissionsModule {}
