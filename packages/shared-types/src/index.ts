export enum WorkspaceRole {
  OWNER = 'OWNER',
  ADMIN = 'ADMIN',
  MEMBER = 'MEMBER',
}

export enum ProjectRole {
  PROJECT_MANAGER = 'PROJECT_MANAGER',
  PROJECT_MEMBER = 'PROJECT_MEMBER',
  GUEST = 'GUEST',
}

export enum ProjectVisibility {
  WORKSPACE = 'WORKSPACE',
  PRIVATE = 'PRIVATE',
}

export enum ProjectStatus {
  ACTIVE = 'ACTIVE',
  COMPLETED = 'COMPLETED',
  ARCHIVED = 'ARCHIVED',
}

export enum TaskType {
  TASK = 'TASK',
  BUG = 'BUG',
  FEATURE = 'FEATURE',
  IMPROVEMENT = 'IMPROVEMENT',
  MILESTONE = 'MILESTONE',
}

export enum Priority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  URGENT = 'URGENT',
}

export enum StatusCategory {
  BACKLOG = 'BACKLOG',
  UNSTARTED = 'UNSTARTED',
  STARTED = 'STARTED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
  BLOCKED = 'BLOCKED',
}

export enum DependencyType {
  BLOCKS = 'BLOCKS',
  IS_BLOCKED_BY = 'IS_BLOCKED_BY',
  RELATES_TO = 'RELATES_TO',
}

export enum InvitationStatus {
  PENDING = 'PENDING',
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
  REVOKED = 'REVOKED',
  EXPIRED = 'EXPIRED',
}

export enum NotificationType {
  TASK_ASSIGNED = 'TASK_ASSIGNED',
  TASK_REASSIGNED = 'TASK_REASSIGNED',
  TASK_STATUS_CHANGED = 'TASK_STATUS_CHANGED',
  TASK_DEADLINE_APPROACHING = 'TASK_DEADLINE_APPROACHING',
  TASK_OVERDUE = 'TASK_OVERDUE',
  COMMENT_CREATED = 'COMMENT_CREATED',
  USER_MENTIONED = 'USER_MENTIONED',
  WORKSPACE_INVITATION = 'WORKSPACE_INVITATION',
  PROJECT_INVITATION = 'PROJECT_INVITATION',
  PROJECT_MEMBER_ADDED = 'PROJECT_MEMBER_ADDED',
  DEPENDENCY_CHANGED = 'DEPENDENCY_CHANGED',
  MILESTONE_APPROACHING = 'MILESTONE_APPROACHING',
}

export enum RealtimeEventName {
  TASK_CREATED = 'task.created',
  TASK_UPDATED = 'task.updated',
  TASK_STATUS_CHANGED = 'task.status_changed',
  TASK_ASSIGNED = 'task.assigned',
  TASK_DELETED = 'task.deleted',
  COMMENT_CREATED = 'comment.created',
  COMMENT_UPDATED = 'comment.updated',
  NOTIFICATION_CREATED = 'notification.created',
  PROJECT_UPDATED = 'project.updated',
  MEMBER_JOINED = 'member.joined',
}

export interface RealtimeEventEnvelope<T = unknown> {
  eventId: string;
  version: 1;
  type: RealtimeEventName;
  workspaceId: string;
  projectId?: string;
  taskId?: string;
  actorId?: string;
  occurredAt: string;
  payload: T;
}

export interface ApiErrorResponse {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
  timestamp: string;
  path: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  nextCursor?: string | null;
}

export const QUEUE_NAMES = {
  OUTBOX: 'teamforge-outbox',
  EMAIL: 'teamforge-email',
  NOTIFICATIONS: 'teamforge-notifications',
  SCHEDULER: 'teamforge-scheduler',
  EXPORTS: 'teamforge-exports',
} as const;
