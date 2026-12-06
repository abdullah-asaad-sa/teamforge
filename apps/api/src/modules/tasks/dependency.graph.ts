import { DependencyType } from '@prisma/client';

export interface DependencyEdge {
  sourceTaskId: string;
  targetTaskId: string;
  type: DependencyType;
}

/**
 * Deterministic DFS cycle detector for blocking task dependencies.
 * Treats `source BLOCKS target` as directed edge source -> target,
 * and `source IS_BLOCKED_BY target` as directed edge target -> source.
 */
export function wouldCreateBlockingCycle(
  existingEdges: DependencyEdge[],
  candidate: DependencyEdge,
): boolean {
  if (candidate.type === DependencyType.RELATES_TO) {
    return false;
  }
  if (candidate.sourceTaskId === candidate.targetTaskId) {
    return true;
  }

  const adj = new Map<string, Set<string>>();
  const addEdge = (from: string, to: string) => {
    if (!adj.has(from)) adj.set(from, new Set());
    adj.get(from)!.add(to);
  };

  for (const edge of existingEdges) {
    if (edge.type === DependencyType.BLOCKS) {
      addEdge(edge.sourceTaskId, edge.targetTaskId);
    } else if (edge.type === DependencyType.IS_BLOCKED_BY) {
      addEdge(edge.targetTaskId, edge.sourceTaskId);
    }
  }

  const from = candidate.type === DependencyType.BLOCKS ? candidate.sourceTaskId : candidate.targetTaskId;
  const to = candidate.type === DependencyType.BLOCKS ? candidate.targetTaskId : candidate.sourceTaskId;

  // Cycle exists iff `from` is already reachable from `to`
  const visited = new Set<string>();
  const stack = [to];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === from) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const neighbors = adj.get(current);
    if (neighbors) {
      for (const next of neighbors) {
        if (!visited.has(next)) stack.push(next);
      }
    }
  }
  return false;
}

/**
 * Deterministic parent-child subtask progress calculator.
 */
export function calculateSubtaskProgress(
  subtasks: Array<{ isCompleted: boolean }>,
): { total: number; completed: number; percentage: number } {
  const total = subtasks.length;
  if (total === 0) return { total: 0, completed: 0, percentage: 0 };
  const completed = subtasks.filter((s) => s.isCompleted).length;
  return { total, completed, percentage: Math.round((completed / total) * 100) };
}
