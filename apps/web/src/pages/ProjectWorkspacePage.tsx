import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  ArrowRight,
  Calendar as CalIcon,
  ChevronLeft,
  ChevronRight,
  Download,
  FilePlus2,
  GanttChart,
  GitBranch,
  Kanban,
  List,
  Lock,
  MessageSquare,
  Plus,
  Search,
  Tag,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatLocaleDate, translateStatusName } from '../i18n';
import { useAppStore } from '../store/app.store';
import { toast } from '../components/ToastProvider';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { TaskDetailModal } from './TaskDetailModal';

const PRIORITY_STYLES: Record<string, string> = {
  URGENT: 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300',
  HIGH: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  MEDIUM: 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
  LOW: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};

const TASK_TYPE_OPTIONS = [
  { value: 'TASK', ar: 'مهمة', en: 'Task' },
  { value: 'FEATURE', ar: 'ميزة جديدة', en: 'Feature' },
  { value: 'BUG', ar: 'خطأ برمجي', en: 'Bug' },
  { value: 'IMPROVEMENT', ar: 'تحسين', en: 'Improvement' },
  { value: 'MILESTONE', ar: 'معلم رئيسي', en: 'Milestone' },
];

function TaskCardContent({ task, locale }: { task: any; locale: 'en' | 'ar' }) {
  const { t } = useTranslation();
  const isAr = locale === 'ar';
  const isOverdue =
    task.dueDate &&
    new Date(task.dueDate) < new Date() &&
    task.status?.category !== 'COMPLETED' &&
    task.status?.category !== 'CANCELLED';

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 min-w-0">
          <span dir="ltr" className="font-mono font-semibold text-slate-500">
            {task.key}
          </span>
          {task.parentTask?.key && (
            <span
              title={`${isAr ? 'فرعية من' : 'Subtask of'} ${task.parentTask.key}: ${task.parentTask.title || ''}`}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-300 text-[10px] font-semibold truncate"
            >
              <GitBranch className="w-2.5 h-2.5 shrink-0" />
              <span dir="ltr">{task.parentTask.key}</span>
            </span>
          )}
        </div>
        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${PRIORITY_STYLES[task.priority] || ''}`}>
          {t(`priorities.${task.priority}`, { defaultValue: task.priority })}
        </span>
      </div>

      <div className="flex items-start justify-between gap-1.5">
        <div className="text-sm font-medium leading-snug line-clamp-2">{task.title}</div>
        {task.canAccess === false && (
          <span
            title={t('task.restricted')}
            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 text-[10px] shrink-0"
          >
            <Lock className="w-3 h-3" /> {t('task.restricted')}
          </span>
        )}
      </div>

      {Array.isArray(task.labels) && task.labels.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {task.labels.slice(0, 3).map((tl: any, idx: number) => {
            const lbl = tl?.label || tl;
            if (!lbl?.name) return null;
            return (
              <span
                key={lbl.id || idx}
                className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold text-white"
                style={{ backgroundColor: lbl.color || '#4f46e5' }}
              >
                {lbl.name}
              </span>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 pt-0.5">
        <span className={isOverdue ? 'text-red-600 font-semibold' : ''}>
          {task.dueDate ? formatLocaleDate(task.dueDate, locale) : t('project.noDueDate')}
        </span>
        <div className="flex items-center gap-2">
          {task._count?.comments > 0 && (
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="w-3 h-3" />
              <span dir="ltr">{task._count.comments}</span>
            </span>
          )}
          {Array.isArray(task.assignees) && task.assignees.length > 0 && (
            <div className="flex -space-x-1.5 rtl:space-x-reverse">
              {task.assignees.slice(0, 3).map((a: any, idx: number) => (
                <span
                  key={a?.user?.id || idx}
                  title={a?.user?.displayName || ''}
                  className="w-5 h-5 rounded-full bg-brand-100 dark:bg-brand-600/40 text-brand-700 dark:text-brand-200 border border-white dark:border-slate-900 flex items-center justify-center text-[9px] font-bold"
                >
                  {(a?.user?.displayName || 'U').slice(0, 2).toUpperCase()}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function KanbanCard({ task, locale, onOpen }: { task: any; locale: 'en' | 'ar'; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
    disabled: task.canAccess === false,
  });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      onClick={onOpen}
      className={`p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm cursor-grab active:cursor-grabbing transition-all ${
        isDragging ? 'opacity-40 ring-2 ring-brand-500' : 'tf-card-hover hover:border-brand-400 hover:shadow'
      }`}
    >
      <TaskCardContent task={task} locale={locale} />
    </div>
  );
}

function KanbanColumn({
  column,
  locale,
  onOpenTask,
}: {
  column: any;
  locale: 'en' | 'ar';
  onOpenTask: (id: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.status.id });
  return (
    <div
      ref={setNodeRef}
      className={`w-72 shrink-0 rounded-xl p-3 bg-slate-100/80 dark:bg-slate-900/60 border transition-colors ${
        isOver ? 'border-brand-500 bg-brand-50/40 dark:bg-brand-950/20' : 'border-slate-200 dark:border-slate-800'
      }`}
    >
      <div className="flex items-center justify-between mb-3 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: column.status.color }} />
          <h3 className="font-semibold text-sm truncate">{translateStatusName(column.status, locale)}</h3>
        </div>
        <span dir="ltr" className="text-xs px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 text-slate-500 font-medium shrink-0">
          {column.tasks.length}
          {column.status.wipLimit ? `/${column.status.wipLimit}` : ''}
        </span>
      </div>
      <div className="space-y-2.5 min-h-[140px]">
        {column.tasks.map((task: any) => (
          <KanbanCard key={task.id} task={task} locale={locale} onOpen={() => onOpenTask(task.id)} />
        ))}
      </div>
    </div>
  );
}

export function ProjectWorkspacePage() {
  const { projectId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { setActiveWorkspaceId, locale } = useAppStore();
  const isAr = locale === 'ar';

  const [view, setView] = useState<'board' | 'list' | 'calendar' | 'timeline'>('board');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(searchParams.get('task'));
  const [activeDragTask, setActiveDragTask] = useState<any | null>(null);

  // Sync selectedTaskId when URL query param changes (e.g. clicking notification or search result)
  const urlTaskId = searchParams.get('task');
  useEffect(() => {
    setSelectedTaskId(urlTaskId);
  }, [urlTaskId]);

  // Quick Add state
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState('MEDIUM');
  const [newTaskAssigneeId, setNewTaskAssigneeId] = useState('');

  // Full Create Task Modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [modalTitle, setModalTitle] = useState('');
  const [modalDesc, setModalDesc] = useState('');
  const [modalType, setModalType] = useState('TASK');
  const [modalPriority, setModalPriority] = useState('MEDIUM');
  const [modalStartDate, setModalStartDate] = useState('');
  const [modalDueDate, setModalDueDate] = useState('');
  const [modalEstMins, setModalEstMins] = useState('');
  const [modalAssigneeId, setModalAssigneeId] = useState('');
  const [modalLabelIds, setModalLabelIds] = useState<string[]>([]);

  // Unified cross-view filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [calCursor, setCalCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  // Require 6px movement before starting a drag so normal clicks open TaskDetailModal cleanly
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const { data: project } = useQuery<any>({
    queryKey: ['project', projectId],
    queryFn: ({ signal }) => api.get(`/projects/${projectId}`, signal),
    enabled: Boolean(projectId),
  });
  const workspaceId = project?.workspaceId ?? null;
  useEffect(() => {
    if (workspaceId) setActiveWorkspaceId(workspaceId);
  }, [workspaceId, setActiveWorkspaceId]);

  const { data: workspaceMembersRaw } = useQuery<any>({
    queryKey: ['members', workspaceId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/members`),
    enabled: Boolean(workspaceId),
  });

  const { data: workspaceLabelsRaw } = useQuery<any>({
    queryKey: ['labels', workspaceId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/labels`),
    enabled: Boolean(workspaceId),
  });

  const workspaceMembers = Array.isArray(workspaceMembersRaw) ? workspaceMembersRaw.filter((m: any) => m?.user?.id) : [];
  const workspaceLabels = Array.isArray(workspaceLabelsRaw) ? workspaceLabelsRaw.filter((l: any) => l?.id) : [];

  const { data: board } = useQuery<any>({
    queryKey: ['board', projectId],
    queryFn: () => api.get(`/projects/${projectId}/board`),
    enabled: Boolean(projectId),
  });

  const { data: taskList } = useQuery<any>({
    queryKey: ['tasks', projectId, filterPriority],
    queryFn: ({ signal }) => api.get(`/projects/${projectId}/tasks${filterPriority ? `?priority=${filterPriority}` : ''}`, signal),
    enabled: Boolean(projectId) && view === 'list',
  });

  const { data: calendarData } = useQuery<any>({
    queryKey: ['calendar', projectId],
    queryFn: () => api.get(`/projects/${projectId}/calendar`),
    enabled: Boolean(projectId) && view === 'calendar',
  });

  const { data: timelineData } = useQuery<any>({
    queryKey: ['timeline', projectId],
    queryFn: () => api.get(`/projects/${projectId}/timeline`),
    enabled: Boolean(projectId) && view === 'timeline',
  });

  const invalidateProjectTasks = () => {
    queryClient.invalidateQueries({ queryKey: ['board', projectId] });
    queryClient.invalidateQueries({ queryKey: ['tasks', projectId] });
    queryClient.invalidateQueries({ queryKey: ['calendar', projectId] });
    queryClient.invalidateQueries({ queryKey: ['timeline', projectId] });
    queryClient.invalidateQueries({ queryKey: ['analytics'] });
  };

  const createTaskMut = useMutation({
    mutationFn: () =>
      api.post(`/projects/${projectId}/tasks`, {
        title: newTaskTitle.trim(),
        priority: newTaskPriority,
        ...(newTaskAssigneeId ? { assigneeIds: [newTaskAssigneeId] } : {}),
      }),
    onSuccess: () => {
      setNewTaskTitle('');
      setNewTaskAssigneeId('');
      toast.success(t('task.created'));
      invalidateProjectTasks();
    },
    onError: (err: any) => toast.error(err.message || 'Error'),
  });

  const isModalDateInvalid = Boolean(modalStartDate && modalDueDate && modalStartDate > modalDueDate);

  const createFullTaskMut = useMutation({
    mutationFn: () => {
      if (isModalDateInvalid) {
        return Promise.reject(
          new Error(
            isAr
              ? 'تاريخ البداية يجب أن يسبق أو يساوي تاريخ الاستحقاق'
              : 'Start date must be before or equal to due date',
          ),
        );
      }
      return api.post(`/projects/${projectId}/tasks`, {
        title: modalTitle.trim(),
        description: modalDesc.trim() || undefined,
        type: modalType,
        priority: modalPriority,
        startDate: modalStartDate ? new Date(modalStartDate).toISOString() : undefined,
        dueDate: modalDueDate ? new Date(modalDueDate).toISOString() : undefined,
        estimatedMinutes: modalEstMins !== '' ? Math.max(0, Number(modalEstMins)) : undefined,
        assigneeIds: modalAssigneeId ? [modalAssigneeId] : undefined,
        labelIds: modalLabelIds.length > 0 ? modalLabelIds : undefined,
      });
    },
    onSuccess: () => {
      setShowCreateModal(false);
      setModalTitle('');
      setModalDesc('');
      setModalType('TASK');
      setModalPriority('MEDIUM');
      setModalStartDate('');
      setModalDueDate('');
      setModalEstMins('');
      setModalAssigneeId('');
      setModalLabelIds([]);
      toast.success(t('task.created'));
      invalidateProjectTasks();
    },
    onError: (err: any) => toast.error(err.message || (isAr ? 'تعذّر إنشاء المهمة' : 'Could not create task')),
  });

  const moveTaskMut = useMutation({
    mutationFn: ({ taskId, statusId }: { taskId: string; statusId: string }) =>
      api.patch(`/tasks/${taskId}/status`, { statusId }),
    onSuccess: () => {
      toast.success(t('task.moved'));
      invalidateProjectTasks();
    },
    onError: (err: any) => toast.error(err.message || 'Transition rejected'),
  });

  const bulkMut = useMutation({
    mutationFn: (payload: { statusId?: string; priority?: string; archive?: boolean }) =>
      api.post(`/projects/${projectId}/tasks/bulk`, { taskIds: selectedIds, ...payload }),
    onSuccess: () => {
      setSelectedIds([]);
      toast.success(t('task.saved'));
      invalidateProjectTasks();
    },
    onError: (err: any) => toast.error(err.message || 'Bulk action failed'),
  });

  const handleDragStart = (event: DragStartEvent) => {
    const id = String(event.active.id);
    const found = board?.columns?.flatMap((c: any) => c.tasks || []).find((tk: any) => tk.id === id);
    setActiveDragTask(found || null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragTask(null);
    const taskId = String(event.active.id);
    const overStatusId = event.over?.id ? String(event.over.id) : null;
    if (!overStatusId) return;
    const currentTask = board?.columns?.flatMap((c: any) => c.tasks || []).find((tk: any) => tk.id === taskId);
    if (currentTask?.statusId === overStatusId) return;
    moveTaskMut.mutate({ taskId, statusId: overStatusId });
  };

  const boardTasks = Array.isArray(board?.columns) ? board.columns.flatMap((column: { tasks: any[] }) => column.tasks) : [];
  const allTasks = Array.isArray(taskList?.items) ? taskList.items : boardTasks;
  const statuses = Array.isArray(project?.workflow?.statuses) ? project.workflow.statuses : [];

  const matchesFilters = (tk: any) => {
    if (!tk) return false;
    if (filterPriority && tk.priority !== filterPriority) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const hitTitle = String(tk.title || '').toLowerCase().includes(q);
      const hitKey = String(tk.key || '').toLowerCase().includes(q);
      const hitLabel = Array.isArray(tk.labels)
        ? tk.labels.some((tl: any) => String(tl?.label?.name || tl?.name || '').toLowerCase().includes(q))
        : false;
      if (!hitTitle && !hitKey && !hitLabel) return false;
    }
    return true;
  };

  const filteredBoardColumns = useMemo(() => {
    if (!Array.isArray(board?.columns)) return [];
    return board.columns.map((col: any) => ({
      ...col,
      tasks: (Array.isArray(col.tasks) ? col.tasks : []).filter(matchesFilters),
    }));
  }, [board, filterPriority, searchQuery]);

  const filteredListTasks = useMemo(() => allTasks.filter(matchesFilters), [allTasks, filterPriority, searchQuery]);

  const filteredCalendarTasks = useMemo(
    () => (Array.isArray(calendarData?.tasks) ? calendarData.tasks : []).filter(matchesFilters),
    [calendarData, filterPriority, searchQuery],
  );

  const filteredTimelineTasks = useMemo(
    () => (Array.isArray(timelineData?.tasks) ? timelineData.tasks : []).filter(matchesFilters),
    [timelineData, filterPriority, searchQuery],
  );

  const openTask = (id: string) => {
    const found =
      board?.columns?.flatMap((c: any) => c.tasks || []).find((tk: any) => tk.id === id) ||
      allTasks.find((tk: any) => tk.id === id) ||
      (Array.isArray(calendarData?.tasks) ? calendarData.tasks : []).find((tk: any) => tk.id === id) ||
      (Array.isArray(timelineData?.tasks) ? timelineData.tasks : []).find((tk: any) => tk.id === id);
    if (found && found.canAccess === false) {
      toast.error(t('task.restrictedToast'));
      return;
    }
    setSelectedTaskId(id);
    setSearchParams({ task: id });
  };

  const closeTask = () => {
    setSelectedTaskId(null);
    setSearchParams({});
  };

  // Calendar grid computation
  const calendarDays = useMemo(() => {
    const year = calCursor.getFullYear();
    const month = calCursor.getMonth();
    const firstDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ date: Date | null }> = [];
    for (let i = 0; i < firstDow; i++) cells.push({ date: null });
    for (let d = 1; d <= daysInMonth; d++) cells.push({ date: new Date(year, month, d) });
    while (cells.length % 7 !== 0) cells.push({ date: null });
    return cells;
  }, [calCursor]);

  const monthTitle = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', {
    month: 'long',
    year: 'numeric',
  }).format(calCursor);

  // Timeline proportional date bounds
  const timelineBounds = useMemo(() => {
    const tasks = filteredTimelineTasks;
    const timestamps: number[] = [];
    for (const tk of tasks) {
      if (tk.startDate) timestamps.push(new Date(tk.startDate).getTime());
      if (tk.dueDate) timestamps.push(new Date(tk.dueDate).getTime());
    }
    if (timestamps.length === 0) {
      const now = Date.now();
      return { min: now - 7 * 86400000, span: 30 * 86400000 };
    }
    const min = Math.min(...timestamps) - 2 * 86400000;
    const max = Math.max(...timestamps) + 3 * 86400000;
    return { min, span: Math.max(7 * 86400000, max - min) };
  }, [filteredTimelineTasks]);

  const daysShortRaw = t('daysShort', { returnObjects: true });
  const daysShort = Array.isArray(daysShortRaw) ? (daysShortRaw as string[]) : ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
  const hasActiveFilters = Boolean(searchQuery.trim() || filterPriority);

  const createModalNode =
    showCreateModal &&
    createPortal(
      <div
        className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
        onClick={() => setShowCreateModal(false)}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="tf-modal-pop bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl shadow-2xl w-full max-w-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900">
            <h2 className="font-bold text-base flex items-center gap-2">
              <FilePlus2 className="w-4 h-4 text-brand-600" />
              {isAr ? 'إنشاء مهمة تفصيلية جديدة' : 'Create Detailed Task'}
            </h2>
            <button
              onClick={() => setShowCreateModal(false)}
              className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4 text-sm max-h-[75vh] overflow-y-auto">
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">{t('task.title')} *</label>
              <input
                value={modalTitle}
                onChange={(e) => setModalTitle(e.target.value)}
                placeholder={isAr ? 'مثال: تصميم واجهة الدفع الإلكتروني' : 'e.g. Build checkout UI'}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent"
                autoFocus
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">{t('task.description')}</label>
              <textarea
                value={modalDesc}
                onChange={(e) => setModalDesc(e.target.value)}
                rows={3}
                placeholder={isAr ? 'أضف تفاصيل التنفيذ ومعايير القبول...' : 'Add task details and acceptance criteria...'}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">{t('task.type')}</label>
                <select
                  value={modalType}
                  onChange={(e) => setModalType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                >
                  {TASK_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {isAr ? opt.ar : opt.en}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">{t('task.priority')}</label>
                <select
                  value={modalPriority}
                  onChange={(e) => setModalPriority(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                >
                  <option value="LOW">{t('priorities.LOW')}</option>
                  <option value="MEDIUM">{t('priorities.MEDIUM')}</option>
                  <option value="HIGH">{t('priorities.HIGH')}</option>
                  <option value="URGENT">{t('priorities.URGENT')}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">{t('task.startDate')}</label>
                <input
                  type="date"
                  value={modalStartDate}
                  onChange={(e) => setModalStartDate(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-900 text-xs ${
                    isModalDateInvalid ? 'border-red-500' : 'border-slate-200 dark:border-slate-700'
                  }`}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">{t('task.dueDate')}</label>
                <input
                  type="date"
                  value={modalDueDate}
                  onChange={(e) => setModalDueDate(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-900 text-xs ${
                    isModalDateInvalid ? 'border-red-500' : 'border-slate-200 dark:border-slate-700'
                  }`}
                />
              </div>
            </div>
            {isModalDateInvalid && (
              <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                {isAr
                  ? 'تاريخ البداية لا يمكن أن يكون بعد تاريخ الاستحقاق.'
                  : 'Start date cannot be after due date.'}
              </p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">
                  {isAr ? 'الوقت المقدر (دقيقة)' : 'Estimated (mins)'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={modalEstMins}
                  onChange={(e) => setModalEstMins(e.target.value)}
                  placeholder="60"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
                />
              </div>
              {board?.isManager && (
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">{t('task.assignees')}</label>
                  <select
                    value={modalAssigneeId}
                    onChange={(e) => setModalAssigneeId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    <option value="">{t('task.selectAssignee')}</option>
                    {workspaceMembers.map((m: any) => (
                      <option key={m.user.id} value={m.user.id}>
                        {m.user.displayName}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {workspaceLabels.length > 0 && (
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1.5 flex items-center gap-1">
                  <Tag className="w-3.5 h-3.5" /> {isAr ? 'التصنيفات' : 'Labels'}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {workspaceLabels.map((lbl: any) => {
                    const selected = modalLabelIds.includes(lbl.id);
                    return (
                      <button
                        key={lbl.id}
                        type="button"
                        onClick={() =>
                          setModalLabelIds((prev) =>
                            selected ? prev.filter((id) => id !== lbl.id) : [...prev, lbl.id],
                          )
                        }
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-all ${
                          selected
                            ? 'text-white shadow-sm'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                        style={
                          selected
                            ? { backgroundColor: lbl.color || '#4f46e5', borderColor: lbl.color || '#4f46e5' }
                            : undefined
                        }
                      >
                        {lbl.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={!modalTitle.trim() || isModalDateInvalid || createFullTaskMut.isPending}
              onClick={() => createFullTaskMut.mutate()}
              className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              {createFullTaskMut.isPending ? t('common.loading') : t('task.create')}
            </button>
          </div>
        </div>
      </div>,
      document.body,
    );

  return (
    <div className="space-y-4 tf-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div dir="ltr" className="text-xs font-mono font-bold text-brand-600 inline-block">
            {project?.key}
          </div>
          <h1 className="text-2xl font-bold">{project?.name || t('nav.projects')}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
            {[
              { id: 'board', label: t('project.board'), icon: Kanban },
              { id: 'list', label: t('project.list'), icon: List },
              { id: 'calendar', label: t('project.calendar'), icon: CalIcon },
              { id: 'timeline', label: t('project.timeline'), icon: GanttChart },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setView(tab.id as any)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                    view === tab.id
                      ? 'bg-brand-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {tab.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={async () => {
              try {
                const csv = await api.get<string>(`/projects/${projectId}/reports/export.csv`);
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${project?.key || 'project'}-tasks.csv`;
                a.click();
                URL.revokeObjectURL(url);
                toast.success(t('project.exportCsv'));
              } catch (err: any) {
                toast.error(err.message || 'Export failed');
              }
            }}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" /> {t('project.exportCsv')}
          </button>
        </div>
      </div>

      {/* Quick Create Bar + Detailed Task Button */}
      <div className="flex flex-wrap gap-2 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
        <input
          value={newTaskTitle}
          onChange={(e) => setNewTaskTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && newTaskTitle.trim() && !createTaskMut.isPending) createTaskMut.mutate();
          }}
          placeholder={t('project.quickAddPlaceholder')}
          className="flex-1 min-w-[200px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent"
        />
        {board?.isManager && (
          <select
            value={newTaskAssigneeId}
            onChange={(e) => setNewTaskAssigneeId(e.target.value)}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="">{t('task.selectAssignee')}</option>
            {workspaceMembers.map((m: any) => (
              <option key={m.user.id} value={m.user.id}>
                {m.user.displayName}
              </option>
            ))}
          </select>
        )}
        <select
          value={newTaskPriority}
          onChange={(e) => setNewTaskPriority(e.target.value)}
          className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
        >
          <option value="LOW">{t('priorities.LOW')}</option>
          <option value="MEDIUM">{t('priorities.MEDIUM')}</option>
          <option value="HIGH">{t('priorities.HIGH')}</option>
          <option value="URGENT">{t('priorities.URGENT')}</option>
        </select>
        <button
          disabled={!newTaskTitle.trim() || createTaskMut.isPending}
          onClick={() => createTaskMut.mutate()}
          className="px-4 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium flex items-center gap-1 disabled:opacity-50 transition-colors"
        >
          <Plus className="w-4 h-4" /> {t('task.create')}
        </button>
        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="px-3.5 py-1.5 rounded-lg border border-brand-200 dark:border-brand-800 bg-brand-50/60 dark:bg-brand-950/30 text-brand-700 dark:text-brand-300 hover:bg-brand-100 dark:hover:bg-brand-900/50 text-sm font-semibold flex items-center gap-1.5 transition-colors"
        >
          <FilePlus2 className="w-4 h-4" />
          {isAr ? 'مهمة تفصيلية' : 'Detailed Task'}
        </button>
      </div>

      {/* Unified Cross-View Search & Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isAr ? 'ابحث بعنوان المهمة، الرمز، أو التصنيف...' : 'Search by title, key, or label...'}
            className="w-full ps-9 pe-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
          />
        </div>
        <select
          value={filterPriority}
          onChange={(e) => setFilterPriority(e.target.value)}
          className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        >
          <option value="">{t('project.allPriorities')}</option>
          <option value="URGENT">{t('priorities.URGENT')}</option>
          <option value="HIGH">{t('priorities.HIGH')}</option>
          <option value="MEDIUM">{t('priorities.MEDIUM')}</option>
          <option value="LOW">{t('priorities.LOW')}</option>
        </select>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setFilterPriority('');
            }}
            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 inline-flex items-center gap-1 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
            {isAr ? 'مسح الفلاتر' : 'Clear filters'}
          </button>
        )}
      </div>

      {/* KANBAN VIEW */}
      {view === 'board' && board && (
        <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
          <div className="flex gap-4 overflow-x-auto pb-4">
            {filteredBoardColumns.map((col: any) => (
              <KanbanColumn key={col.status.id} column={col} locale={locale} onOpenTask={openTask} />
            ))}
          </div>
          <DragOverlay>
            {activeDragTask ? (
              <div className="w-72 p-3 rounded-xl bg-white dark:bg-slate-900 border-2 border-brand-500 shadow-2xl opacity-95">
                <TaskCardContent task={activeDragTask} locale={locale} />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {/* LIST VIEW */}
      {view === 'list' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          {selectedIds.length > 0 && (
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-brand-50/40 dark:bg-brand-950/20">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold">{t('project.selectedCount', { count: selectedIds.length })}</span>
                <button
                  onClick={() => bulkMut.mutate({ priority: 'HIGH' })}
                  className="px-2.5 py-1 rounded bg-amber-100 text-amber-800 font-medium"
                >
                  {t('project.markHigh')}
                </button>
                <button
                  onClick={() => bulkMut.mutate({ archive: true })}
                  className="px-2.5 py-1 rounded bg-red-100 text-red-700 font-medium"
                >
                  {t('project.archive')}
                </button>
              </div>
              <button
                onClick={() => setSelectedIds([])}
                className="text-xs text-slate-500 hover:underline"
              >
                {t('common.cancel')}
              </button>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
                <tr>
                  <th className="p-3 w-8"></th>
                  <th className="p-3 text-start">{t('task.key')}</th>
                  <th className="p-3 text-start">{t('task.title')}</th>
                  <th className="p-3 text-start">{t('task.status')}</th>
                  <th className="p-3 text-start">{t('task.priority')}</th>
                  <th className="p-3 text-start">{t('task.dueDate')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredListTasks.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-sm text-slate-400">
                      {t('common.empty')}
                    </td>
                  </tr>
                ) : (
                  filteredListTasks.map((tk: any) => (
                    <tr key={tk.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="p-3">
                        <input
                          type="checkbox"
                          disabled={tk.canAccess === false}
                          checked={selectedIds.includes(tk.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked ? [...prev, tk.id] : prev.filter((id) => id !== tk.id),
                            )
                          }
                        />
                      </td>
                      <td dir="ltr" className="p-3 font-mono text-xs text-brand-600 text-start">
                        {tk.key}
                      </td>
                      <td className="p-3 font-medium cursor-pointer" onClick={() => openTask(tk.id)}>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="hover:underline">{tk.title}</span>
                          {tk.parentTask?.key && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-300 text-[10px] font-semibold">
                              <GitBranch className="w-2.5 h-2.5" />
                              <span dir="ltr">{tk.parentTask.key}</span>
                            </span>
                          )}
                          {tk.canAccess === false && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 text-[10px]">
                              <Lock className="w-3 h-3" /> {t('task.restricted')}
                            </span>
                          )}
                          {Array.isArray(tk.labels) &&
                            tk.labels.slice(0, 3).map((tl: any, idx: number) => {
                              const lbl = tl?.label || tl;
                              if (!lbl?.name) return null;
                              return (
                                <span
                                  key={lbl.id || idx}
                                  className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold text-white"
                                  style={{ backgroundColor: lbl.color || '#4f46e5' }}
                                >
                                  {lbl.name}
                                </span>
                              );
                            })}
                        </div>
                      </td>
                      <td className="p-3 text-xs">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: tk.status?.color }} />
                          {translateStatusName(tk.status, locale)}
                        </span>
                      </td>
                      <td className="p-3 text-xs">
                        <span className={`px-2 py-0.5 rounded font-semibold ${PRIORITY_STYLES[tk.priority] || ''}`}>
                          {t(`priorities.${tk.priority}`, { defaultValue: tk.priority })}
                        </span>
                      </td>
                      <td className="p-3 text-xs text-slate-500">{formatLocaleDate(tk.dueDate, locale)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MONTHLY CALENDAR GRID VIEW (RTL-safe) */}
      {view === 'calendar' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base">{monthTitle}</h2>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setCalCursor(new Date(calCursor.getFullYear(), calCursor.getMonth() - 1, 1))}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
              </button>
              <button
                onClick={() => {
                  const now = new Date();
                  setCalCursor(new Date(now.getFullYear(), now.getMonth(), 1));
                }}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t('project.today')}
              </button>
              <button
                onClick={() => setCalCursor(new Date(calCursor.getFullYear(), calCursor.getMonth() + 1, 1))}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4 rtl:rotate-180" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-500">
            {daysShort.map((d) => (
              <div key={d} className="py-1.5">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarDays.map((cell, idx) => {
              if (!cell.date) {
                return <div key={idx} className="min-h-[84px] rounded-lg bg-slate-50/60 dark:bg-slate-950/40" />;
              }
              const cellStr = cell.date.toDateString();
              const isToday = cellStr === new Date().toDateString();
              const dayTasks = filteredCalendarTasks.filter(
                (tk: any) => tk.dueDate && new Date(tk.dueDate).toDateString() === cellStr,
              );
              return (
                <div
                  key={idx}
                  className={`min-h-[84px] p-1.5 rounded-lg border space-y-1 ${
                    isToday
                      ? 'border-brand-500 bg-brand-50/30 dark:bg-brand-950/20'
                      : 'border-slate-100 dark:border-slate-800'
                  }`}
                >
                  <div dir="ltr" className={`text-[11px] font-semibold text-end ${isToday ? 'text-brand-600' : 'text-slate-400'}`}>
                    {cell.date.getDate()}
                  </div>
                  {dayTasks.map((tk: any) => (
                    <button
                      key={tk.id}
                      onClick={() => openTask(tk.id)}
                      className="w-full text-start px-1.5 py-0.5 rounded text-[11px] font-medium truncate text-white block"
                      style={{ backgroundColor: tk.status?.color || '#4f46e5' }}
                      title={`${tk.key}: ${tk.title}`}
                    >
                      {tk.canAccess === false ? '🔒 ' : ''}
                      {tk.key} {tk.title}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* PROPORTIONAL TIMELINE / GANTT VIEW (RTL-safe) */}
      {view === 'timeline' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">{t('project.timelineTitle')}</h2>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span>{formatLocaleDate(new Date(timelineBounds.min).toISOString(), locale)}</span>
              <span>—</span>
              <span>{formatLocaleDate(new Date(timelineBounds.min + timelineBounds.span).toISOString(), locale)}</span>
            </div>
          </div>
          <div className="space-y-3">
            {filteredTimelineTasks.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">{t('common.empty')}</p>
            ) : (
              filteredTimelineTasks.map((tk: any) => {
                const startMs = tk.startDate
                  ? new Date(tk.startDate).getTime()
                  : tk.dueDate
                    ? new Date(tk.dueDate).getTime() - 2 * 86400000
                    : timelineBounds.min;
                const endMs = tk.dueDate ? new Date(tk.dueDate).getTime() : startMs + 3 * 86400000;
                const leftPct = Math.max(0, Math.min(85, ((startMs - timelineBounds.min) / timelineBounds.span) * 100));
                const widthPct = Math.max(
                  12,
                  Math.min(100 - leftPct, ((Math.max(endMs, startMs + 86400000) - startMs) / timelineBounds.span) * 100),
                );

                return (
                  <div
                    key={tk.id}
                    onClick={() => openTask(tk.id)}
                    className="flex flex-col md:flex-row md:items-center gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer hover:border-brand-400 transition-colors"
                  >
                    <div className="w-60 shrink-0 truncate flex items-center gap-1.5">
                      {tk.canAccess === false && <Lock className="w-3 h-3 text-slate-400 shrink-0" />}
                      <span dir="ltr" className="inline-block font-mono text-xs text-brand-600">
                        {tk.key}
                      </span>
                      <span className="text-sm font-medium truncate">{tk.title}</span>
                    </div>
                    <div className="flex-1 h-7 bg-slate-100 dark:bg-slate-800 rounded-lg relative overflow-hidden">
                      <div
                        className="absolute top-1 bottom-1 rounded-md px-2 flex items-center gap-1 text-[10px] text-white font-semibold truncate"
                        style={{
                          insetInlineStart: `${leftPct}%`,
                          width: `${widthPct}%`,
                          backgroundColor: tk.status?.color || '#4f46e5',
                        }}
                      >
                        <span className="truncate">
                          {tk.startDate ? formatLocaleDate(tk.startDate, locale) : t('project.unscheduled')}
                        </span>
                        <ArrowRight className="w-3 h-3 shrink-0 rtl:rotate-180" />
                        <span className="truncate">
                          {tk.dueDate ? formatLocaleDate(tk.dueDate, locale) : t('project.noDueDate')}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {createModalNode}

      {selectedTaskId && (
        <ErrorBoundary key={selectedTaskId} variant="modal" onClose={closeTask}>
          <TaskDetailModal
            taskId={selectedTaskId}
            projectId={projectId}
            workspaceId={workspaceId}
            statuses={statuses}
            allTasks={allTasks}
            onClose={closeTask}
          />
        </ErrorBoundary>
      )}
    </div>
  );
}
