# Entity Relationship Diagram (ERD)
```mermaid
erDiagram
  User ||--o| UserProfile : has
  User ||--o{ UserSession : owns
  User ||--o{ WorkspaceMember : joins
  Workspace ||--o{ WorkspaceMember : has
  Workspace ||--o{ WorkspaceInvitation : issues
  Workspace ||--o{ Workflow : defines
  Workspace ||--o{ Project : owns
  Workflow ||--o{ WorkflowStatus : contains
  Workflow ||--o{ WorkflowTransition : allows
  Project ||--o{ ProjectMember : assigns
  Project ||--o{ ProjectMilestone : tracks
  Project ||--o{ Task : contains
  WorkflowStatus ||--o{ Task : classifies
  Task ||--o{ Task : parent_of
  Task ||--o{ TaskAssignee : assigned_to
  Task ||--o{ TaskDependency : depends_on
  Task ||--o{ TaskComment : discusses
  Task ||--o{ Attachment : attaches
  Task ||--o{ TaskTimeEntry : logs
  Workspace ||--o{ ActivityLog : audits
  Workspace ||--o{ OutboxEvent : emits
```
