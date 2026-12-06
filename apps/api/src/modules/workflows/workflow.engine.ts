import { StatusCategory } from '@prisma/client';

export interface WorkflowTransitionCheckInput {
  fromStatusId: string;
  toStatusId: string;
  toStatusCategory: StatusCategory;
  toStatusWipLimit: number | null;
  currentTasksInTargetStatus: number;
  allowedTransitions: Array<{ fromStatusId: string; toStatusId: string }>;
  hasOpenBlockingDependencies: boolean;
  allowBlockedInProgress: boolean;
}

export interface WorkflowTransitionCheckResult {
  allowed: boolean;
  code?: string;
  reason?: string;
}

export function validateWorkflowTransition(
  input: WorkflowTransitionCheckInput,
): WorkflowTransitionCheckResult {
  if (input.fromStatusId === input.toStatusId) {
    return { allowed: true };
  }

  // If explicit transitions are configured on the workflow, enforce them
  if (input.allowedTransitions.length > 0) {
    const permitted = input.allowedTransitions.some(
      (t) => t.fromStatusId === input.fromStatusId && t.toStatusId === input.toStatusId,
    );
    if (!permitted) {
      return {
        allowed: false,
        code: 'INVALID_WORKFLOW_TRANSITION',
        reason: 'This status transition is not permitted by the project workflow',
      };
    }
  }

  // Enforce WIP limit on target column
  if (
    input.toStatusWipLimit !== null &&
    input.toStatusWipLimit > 0 &&
    input.currentTasksInTargetStatus >= input.toStatusWipLimit
  ) {
    return {
      allowed: false,
      code: 'WIP_LIMIT_EXCEEDED',
      reason: `Target status WIP limit (${input.toStatusWipLimit}) has been reached`,
    };
  }

  // Enforce blocked dependency rule when entering STARTED/COMPLETED categories
  if (
    !input.allowBlockedInProgress &&
    input.hasOpenBlockingDependencies &&
    (input.toStatusCategory === StatusCategory.STARTED || input.toStatusCategory === StatusCategory.COMPLETED)
  ) {
    return {
      allowed: false,
      code: 'TASK_BLOCKED_BY_DEPENDENCY',
      reason: 'Task cannot enter an active or completed state while open blocking dependencies exist',
    };
  }

  return { allowed: true };
}
