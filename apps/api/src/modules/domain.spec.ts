import { DependencyType, ProjectRole, ProjectVisibility, StatusCategory, WorkspaceRole } from '@prisma/client';
import { evaluateProjectPermission, evaluateWorkspacePermission } from './permissions/permissions.module';
import { validateWorkflowTransition } from './workflows/workflow.engine';
import { calculateSubtaskProgress, wouldCreateBlockingCycle } from './tasks/dependency.graph';

describe('TeamForge Core Domain Rules (Unit Tests)', () => {
  describe('RBAC Permission Policies', () => {
    it('restricts workspace deletion strictly to OWNER', () => {
      expect(evaluateWorkspacePermission(WorkspaceRole.OWNER, 'workspace:delete')).toBe(true);
      expect(evaluateWorkspacePermission(WorkspaceRole.ADMIN, 'workspace:delete')).toBe(false);
      expect(evaluateWorkspacePermission(WorkspaceRole.MEMBER, 'workspace:delete')).toBe(false);
    });

    it('blocks non-member access to PRIVATE projects for regular workspace members', () => {
      expect(
        evaluateProjectPermission({
          workspaceRole: WorkspaceRole.MEMBER,
          projectRole: null,
          visibility: ProjectVisibility.PRIVATE,
          action: 'project:read',
        }),
      ).toBe(false);
    });

    it('enforces GUEST permission limits on projects', () => {
      expect(
        evaluateProjectPermission({
          workspaceRole: WorkspaceRole.MEMBER,
          projectRole: ProjectRole.GUEST,
          visibility: ProjectVisibility.PRIVATE,
          action: 'comment:create',
        }),
      ).toBe(true);
      expect(
        evaluateProjectPermission({
          workspaceRole: WorkspaceRole.MEMBER,
          projectRole: ProjectRole.GUEST,
          visibility: ProjectVisibility.PRIVATE,
          action: 'task:create',
        }),
      ).toBe(false);
      expect(
        evaluateProjectPermission({
          workspaceRole: WorkspaceRole.MEMBER,
          projectRole: ProjectRole.GUEST,
          visibility: ProjectVisibility.PRIVATE,
          action: 'project:view_reports',
        }),
      ).toBe(false);
    });
  });

  describe('Deterministic Workflow Transition Engine', () => {
    it('rejects disallowed status transitions', () => {
      const res = validateWorkflowTransition({
        fromStatusId: 's1',
        toStatusId: 's3',
        toStatusCategory: StatusCategory.COMPLETED,
        toStatusWipLimit: null,
        currentTasksInTargetStatus: 0,
        allowedTransitions: [{ fromStatusId: 's1', toStatusId: 's2' }],
        hasOpenBlockingDependencies: false,
        allowBlockedInProgress: false,
      });
      expect(res.allowed).toBe(false);
      expect(res.code).toBe('INVALID_WORKFLOW_TRANSITION');
    });

    it('enforces WIP limits on target columns', () => {
      const res = validateWorkflowTransition({
        fromStatusId: 's1',
        toStatusId: 's2',
        toStatusCategory: StatusCategory.STARTED,
        toStatusWipLimit: 2,
        currentTasksInTargetStatus: 2,
        allowedTransitions: [{ fromStatusId: 's1', toStatusId: 's2' }],
        hasOpenBlockingDependencies: false,
        allowBlockedInProgress: false,
      });
      expect(res.allowed).toBe(false);
      expect(res.code).toBe('WIP_LIMIT_EXCEEDED');
    });

    it('blocks entering STARTED state when open blocking dependencies exist', () => {
      const res = validateWorkflowTransition({
        fromStatusId: 's1',
        toStatusId: 's2',
        toStatusCategory: StatusCategory.STARTED,
        toStatusWipLimit: null,
        currentTasksInTargetStatus: 0,
        allowedTransitions: [{ fromStatusId: 's1', toStatusId: 's2' }],
        hasOpenBlockingDependencies: true,
        allowBlockedInProgress: false,
      });
      expect(res.allowed).toBe(false);
      expect(res.code).toBe('TASK_BLOCKED_BY_DEPENDENCY');
    });
  });

  describe('Dependency Graph Cycle Detection & Subtask Progress', () => {
    it('detects direct and transitive circular blocking dependencies', () => {
      const edges = [
        { sourceTaskId: 'A', targetTaskId: 'B', type: DependencyType.BLOCKS },
        { sourceTaskId: 'B', targetTaskId: 'C', type: DependencyType.BLOCKS },
      ];
      expect(wouldCreateBlockingCycle(edges, { sourceTaskId: 'C', targetTaskId: 'A', type: DependencyType.BLOCKS })).toBe(true);
      expect(wouldCreateBlockingCycle(edges, { sourceTaskId: 'A', targetTaskId: 'A', type: DependencyType.BLOCKS })).toBe(true);
      expect(wouldCreateBlockingCycle(edges, { sourceTaskId: 'A', targetTaskId: 'D', type: DependencyType.BLOCKS })).toBe(false);
      expect(wouldCreateBlockingCycle(edges, { sourceTaskId: 'C', targetTaskId: 'A', type: DependencyType.RELATES_TO })).toBe(false);
    });

    it('calculates subtask completion progress deterministically', () => {
      expect(calculateSubtaskProgress([])).toEqual({ total: 0, completed: 0, percentage: 0 });
      expect(
        calculateSubtaskProgress([{ isCompleted: true }, { isCompleted: true }, { isCompleted: false }]),
      ).toEqual({ total: 3, completed: 2, percentage: 67 });
    });
  });
});
