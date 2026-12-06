import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  FileText,
  Flag,
  GitBranch,
  Link2,
  MessageSquare,
  Paperclip,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  Square,
  Tag,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import {
  formatLocaleDate,
  translateActivityAction,
  translateDependencyType,
  translateStatusName,
} from '../i18n';
import { useAppStore } from '../store/app.store';
import { toast } from '../components/ToastProvider';

interface Props {
  taskId: string;
  projectId: string;
  workspaceId: string | null;
  statuses: any[];
  allTasks: any[];
  onClose: () => void;
}

const TASK_TYPE_LABELS_AR: Record<string, string> = {
  TASK: 'مهمة',
  BUG: 'خطأ برمجي',
  FEATURE: 'ميزة جديدة',
  IMPROVEMENT: 'تحسين',
  MILESTONE: 'معلم رئيسي',
};

const TASK_TYPE_LABELS_EN: Record<string, string> = {
  TASK: 'Task',
  BUG: 'Bug',
  FEATURE: 'Feature',
  IMPROVEMENT: 'Improvement',
  MILESTONE: 'Milestone',
};

function toSafeArray<T = any>(val: unknown): T[] {
  if (Array.isArray(val)) return val as T[];
  if (val && typeof val === 'object' && Array.isArray((val as any).items)) {
    return (val as any).items as T[];
  }
  return [];
}

function formatErrorMessage(err: unknown, fallback: string): string {
  if (!err) return fallback;
  const raw = (err as any)?.message ?? err;
  if (typeof raw === 'string' && raw.trim()) return raw;
  if (Array.isArray(raw)) {
    const joined = raw.map((item) => (typeof item === 'string' ? item : String(item))).join(' — ');
    if (joined.trim()) return joined;
  }
  return fallback;
}

export function TaskDetailModal({ taskId, projectId, workspaceId, statuses, allTasks, onClose }: Props) {
  const { t } = useTranslation();
  const { locale, user } = useAppStore();
  const isAr = locale === 'ar';
  const queryClient = useQueryClient();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [activeTab, setActiveTab] = useState<'details' | 'comments' | 'attachments' | 'activity'>('details');

  const safeStatuses = toSafeArray(statuses);
  const safeAllTasks = toSafeArray(allTasks);

  const {
    data: task,
    isLoading,
    isError,
    error: fetchError,
    refetch,
  } = useQuery<any>({
    queryKey: ['task', taskId],
    queryFn: ({ signal }) => api.get(`/tasks/${taskId}`, signal),
    retry: false,
  });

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

  const { data: milestonesRaw } = useQuery<any>({
    queryKey: ['milestones', projectId],
    queryFn: () => api.get(`/projects/${projectId}/milestones`),
    enabled: Boolean(projectId),
  });

  const { data: commentsRaw } = useQuery<any>({
    queryKey: ['comments', taskId],
    queryFn: () => api.get(`/tasks/${taskId}/comments`),
    enabled: Boolean(task?.id && activeTab === 'comments'),
  });

  const { data: attachmentsRaw } = useQuery<any>({
    queryKey: ['attachments', taskId],
    queryFn: () => api.get(`/tasks/${taskId}/attachments`),
    enabled: Boolean(task?.id && activeTab === 'attachments'),
  });

  const { data: activityRaw } = useQuery<any>({
    queryKey: ['task-activity', taskId],
    queryFn: () => api.get(`/tasks/${taskId}/activity`),
    enabled: Boolean(task?.id && activeTab === 'activity'),
  });

  const { data: timeSummary } = useQuery<any>({
    queryKey: ['time-summary'],
    queryFn: () => api.get('/time-entries/me/summary'),
    enabled: Boolean(task?.id),
  });

  const workspaceMembers = toSafeArray(workspaceMembersRaw).filter((m: any) => m?.user?.id);
  const workspaceLabels = toSafeArray(workspaceLabelsRaw).filter((l: any) => l?.id);
  const milestones = toSafeArray(milestonesRaw).filter((m: any) => m?.id);
  const comments = toSafeArray(commentsRaw).filter((c: any) => c?.id);
  const attachments = toSafeArray(attachmentsRaw).filter((a: any) => a?.id);
  const activity = toSafeArray(activityRaw).filter((a: any) => a?.id);

  // Form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState('TASK');
  const [priority, setPriority] = useState('MEDIUM');
  const [milestoneId, setMilestoneId] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState('');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');

  const draftBase = useRef<any>(null);

  // Collaboration state
  const [commentText, setCommentText] = useState('');
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [subtaskTitle, setSubtaskTitle] = useState('');
  const [depTargetId, setDepTargetId] = useState('');
  const [depType, setDepType] = useState('BLOCKS');
  const [selectedHelperId, setSelectedHelperId] = useState('');
  const [manualMins, setManualMins] = useState('30');
  const [manualDesc, setManualDesc] = useState('');
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [error, setError] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);

  const setDraftFromTask = useCallback((record: any) => {
    draftBase.current = record;
    setTitle(record.title || '');
    setDescription(record.description || '');
    setType(record.type || 'TASK');
    setPriority(record.priority || 'MEDIUM');
    setMilestoneId(record.milestoneId || '');
    setEstimatedMinutes(record.estimatedMinutes == null ? '' : String(record.estimatedMinutes));
    setStartDate(record.startDate ? String(record.startDate).slice(0, 10) : '');
    setDueDate(record.dueDate ? String(record.dueDate).slice(0, 10) : '');
  }, []);

  const isDateRangeInvalid = Boolean(startDate && dueDate && startDate > dueDate);

  const base = draftBase.current;
  const hasUnsavedChanges = Boolean(base && (
    title !== (base.title || '') || description !== (base.description || '') || type !== (base.type || 'TASK') ||
    priority !== (base.priority || 'MEDIUM') || milestoneId !== (base.milestoneId || '') ||
    estimatedMinutes !== (base.estimatedMinutes == null ? '' : String(base.estimatedMinutes)) ||
    startDate !== (base.startDate ? String(base.startDate).slice(0, 10) : '') ||
    dueDate !== (base.dueDate ? String(base.dueDate).slice(0, 10) : '')
  ));
  const hasConflict = Boolean(base && task && base.version !== task.version && hasUnsavedChanges);

  useEffect(() => {
    if (task?.id && !hasUnsavedChanges && draftBase.current?.version !== task.version) setDraftFromTask(task);
  }, [task, hasUnsavedChanges, setDraftFromTask]);

  useEffect(() => {
    const trigger = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (hasUnsavedChanges) setConfirmDiscard(true);
        else onClose();
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const dialog = dialogRef.current;
        const controls = Array.from<HTMLElement>(dialog.querySelectorAll<HTMLElement>(
          'button:not(:disabled), a[href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]',
        )).filter((element) => element.getClientRects().length > 0);
        const edge = e.shiftKey ? controls[0] : controls.at(-1);
        if (!controls.length || !controls.includes(document.activeElement as HTMLElement) || document.activeElement === edge) {
          e.preventDefault();
          (e.shiftKey ? controls.at(-1) : controls[0])?.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, hasUnsavedChanges]);

  const activeTimer = timeSummary?.activeTimer?.taskId === taskId ? timeSummary.activeTimer : null;

  useEffect(() => {
    if (!activeTimer?.startedAt) {
      setElapsedSec(0);
      return;
    }
    const tick = () =>
      setElapsedSec(Math.max(0, Math.floor((Date.now() - new Date(activeTimer.startedAt).getTime()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [activeTimer]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['task', taskId] });
    queryClient.invalidateQueries({ queryKey: ['task-activity', taskId] });
    queryClient.invalidateQueries({ queryKey: ['board', projectId] });
    queryClient.invalidateQueries({ queryKey: ['tasks', projectId] });
    queryClient.invalidateQueries({ queryKey: ['calendar', projectId] });
    queryClient.invalidateQueries({ queryKey: ['timeline', projectId] });
    queryClient.invalidateQueries({ queryKey: ['analytics'] });
  };

  const updateMut = useMutation({
    mutationFn: () => {
      if (isDateRangeInvalid) {
        return Promise.reject(
          new Error(
            isAr
              ? 'تاريخ البداية يجب أن يسبق أو يساوي تاريخ الاستحقاق'
              : 'Start date must be before or equal to due date',
          ),
        );
      }
      return api.patch(`/tasks/${taskId}`, {
        expectedVersion: draftBase.current?.version ?? 1,
        title: title.trim(),
        description,
        type,
        priority,
        milestoneId: milestoneId || null,
        estimatedMinutes: estimatedMinutes !== '' ? Math.max(0, Number(estimatedMinutes)) : null,
        startDate: startDate ? new Date(startDate).toISOString() : null,
        dueDate: dueDate ? new Date(dueDate).toISOString() : null,
      });
    },
    onSuccess: (saved) => {
      setDraftFromTask(saved);
      queryClient.setQueryData(['task', taskId], (current: any) => ({ ...current, ...(saved as object) }));
      setError('');
      toast.success(t('task.saved'));
      invalidateAll();
    },
    onError: (err: any) => {
      if (err instanceof ApiError && err.statusCode === 409) {
        setError(t('task.conflictWarning'));
        void refetch();
      } else {
        setError(formatErrorMessage(err, isAr ? 'تعذّر حفظ التعديلات' : 'Update failed'));
      }
    },
  });

  const statusMut = useMutation({
    mutationFn: (statusId: string) => api.patch(`/tasks/${taskId}/status`, { statusId }),
    onSuccess: () => {
      setError('');
      toast.success(t('task.moved'));
      invalidateAll();
    },
    onError: (err: any) =>
      setError(formatErrorMessage(err, isAr ? 'الانتقال غير مسموح وفق مسار العمل' : 'Status transition denied')),
  });

  const labelsMut = useMutation({
    mutationFn: (labelIds: string[]) => api.patch(`/tasks/${taskId}/labels`, { labelIds }),
    onSuccess: () => {
      toast.success(isAr ? 'تم تحديث التصنيفات' : 'Labels updated');
      invalidateAll();
    },
    onError: (err: any) =>
      toast.error(formatErrorMessage(err, isAr ? 'تعذّر تحديث التصنيفات' : 'Failed to update labels')),
  });

  const toggleSubtaskMut = useMutation({
    mutationFn: ({ subId, targetStatusId }: { subId: string; targetStatusId: string }) =>
      api.patch(`/tasks/${subId}/status`, { statusId: targetStatusId }),
    onSuccess: () => {
      invalidateAll();
      toast.success(t('task.moved'));
    },
    onError: (err: any) => toast.error(formatErrorMessage(err, 'Error')),
  });

  const deleteMut = useMutation({
    mutationFn: () => api.delete(`/tasks/${taskId}`),
    onSuccess: () => {
      toast.info(t('task.deleted'));
      invalidateAll();
      onClose();
    },
    onError: (err: any) =>
      toast.error(formatErrorMessage(err, isAr ? 'ليست لديك صلاحية الأرشفة' : 'Delete failed')),
  });

  const assigneesMut = useMutation({
    mutationFn: (assigneeIds: string[]) => api.patch(`/tasks/${taskId}/assignees`, { assigneeIds }),
    onSuccess: () => {
      toast.success(t('task.saved'));
      invalidateAll();
    },
    onError: (err: any) => toast.error(formatErrorMessage(err, 'Not authorized')),
  });

  const addHelperMut = useMutation({
    mutationFn: (userId: string) => api.post(`/tasks/${taskId}/helpers`, { userId }),
    onSuccess: () => {
      setSelectedHelperId('');
      toast.success(t('task.helperAdded'));
      invalidateAll();
    },
    onError: (err: any) => toast.error(formatErrorMessage(err, 'Not authorized')),
  });

  const removeHelperMut = useMutation({
    mutationFn: (helperUserId: string) => api.delete(`/tasks/${taskId}/helpers/${helperUserId}`),
    onSuccess: () => {
      toast.info(t('task.helperRemoved'));
      invalidateAll();
    },
    onError: (err: any) => toast.error(formatErrorMessage(err, 'Not authorized')),
  });

  const commentMut = useMutation({
    mutationFn: () => api.post(`/tasks/${taskId}/comments`, { content: commentText.trim() }),
    onSuccess: () => {
      setCommentText('');
      queryClient.invalidateQueries({ queryKey: ['comments', taskId] });
      toast.success(isAr ? 'تمت إضافة التعليق' : 'Comment added');
    },
    onError: (err: any) => toast.error(formatErrorMessage(err, 'Error')),
  });

  const editCommentMut = useMutation({
    mutationFn: ({ id, content }: { id: string; content: string }) => api.patch(`/comments/${id}`, { content }),
    onSuccess: () => {
      setEditingCommentId(null);
      setEditingCommentText('');
      queryClient.invalidateQueries({ queryKey: ['comments', taskId] });
      toast.success(isAr ? 'تم تعديل التعليق' : 'Comment updated');
    },
    onError: (err: any) => toast.error(formatErrorMessage(err, 'Error')),
  });

  const deleteCommentMut = useMutation({
    mutationFn: (id: string) => api.delete(`/comments/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['comments', taskId] });
      toast.info(isAr ? 'تم حذف التعليق' : 'Comment deleted');
    },
  });

  const subtaskMut = useMutation({
    mutationFn: () => api.post(`/projects/${projectId}/tasks`, { title: subtaskTitle.trim(), parentTaskId: taskId }),
    onSuccess: () => {
      setSubtaskTitle('');
      toast.success(t('task.created'));
      invalidateAll();
    },
    onError: (err: any) => toast.error(formatErrorMessage(err, 'Error')),
  });

  const depMut = useMutation({
    mutationFn: () => api.post(`/tasks/${taskId}/dependencies`, { targetTaskId: depTargetId, type: depType }),
    onSuccess: () => {
      setDepTargetId('');
      setError('');
      toast.success(isAr ? 'تم ربط التبعية بنجاح' : 'Dependency linked');
      invalidateAll();
    },
    onError: (err: any) =>
      setError(
        formatErrorMessage(err, isAr ? 'تعذّر ربط التبعية (قد تسبب دورة دائرية)' : 'Could not add dependency'),
      ),
  });

  const removeDepMut = useMutation({
    mutationFn: (depId: string) => api.delete(`/tasks/${taskId}/dependencies/${depId}`),
    onSuccess: () => {
      toast.info(isAr ? 'تم إزالة التبعية' : 'Dependency removed');
      invalidateAll();
    },
  });

  const startTimerMut = useMutation({
    mutationFn: () => api.post(`/tasks/${taskId}/time-entries/start`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['time-summary'] });
      toast.success(isAr ? 'بدأ المؤقت' : 'Timer started');
      invalidateAll();
    },
    onError: (err: any) => toast.error(formatErrorMessage(err, 'Error')),
  });

  const stopTimerMut = useMutation({
    mutationFn: (entryId: string) => api.post(`/time-entries/${entryId}/stop`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['time-summary'] });
      toast.success(isAr ? 'تم إيقاف المؤقت وحفظ الوقت' : 'Timer stopped');
      invalidateAll();
    },
  });

  const manualTimeMut = useMutation({
    mutationFn: () =>
      api.post(`/tasks/${taskId}/time-entries`, {
        durationMinutes: Math.max(1, Number(manualMins)),
        description: manualDesc.trim() || undefined,
      }),
    onSuccess: () => {
      setManualDesc('');
      queryClient.invalidateQueries({ queryKey: ['time-summary'] });
      toast.success(isAr ? 'تم تسجيل الوقت بنجاح' : 'Time logged');
      invalidateAll();
    },
    onError: (err: any) => toast.error(formatErrorMessage(err, 'Error')),
  });

  const deleteTimeMut = useMutation({
    mutationFn: (entryId: string) => api.delete(`/time-entries/${entryId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['time-summary'] });
      invalidateAll();
    },
  });

  const deleteAttachmentMut = useMutation({
    mutationFn: (attId: string) => api.delete(`/attachments/${attId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attachments', taskId] });
      toast.info(isAr ? 'تم حذف المرفق' : 'Attachment deleted');
    },
  });

  const uploadFile = async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    try {
      await api.post(`/tasks/${taskId}/attachments`, fd);
      queryClient.invalidateQueries({ queryKey: ['attachments', taskId] });
      toast.success(`${isAr ? 'تم رفع الملف:' : 'Uploaded:'} ${file.name}`);
    } catch (err: any) {
      toast.error(
        formatErrorMessage(err, isAr ? 'فشل رفع الملف (تحقق من صيغة وحجم الملف)' : 'Upload failed'),
      );
    }
  };

  const renderModal = (content: React.ReactNode) => {
    if (typeof document !== 'undefined' && document.body) {
      return createPortal(content, document.body);
    }
    return content;
  };

  if (isError && (!task || (fetchError instanceof ApiError && [403, 404].includes(fetchError.statusCode)))) {
    const errMsg = formatErrorMessage(
      fetchError,
      isAr ? 'تعذّر تحميل تفاصيل المهمة أو ليست لديك صلاحية الوصول إليها.' : 'Failed to load task details.',
    );
    return renderModal(
      <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4" onClick={onClose}>
        <div
          ref={dialogRef} role="dialog" aria-modal="true" aria-label={isAr ? 'تعذّر فتح المهمة' : 'Unable to open task'} tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
          className="tf-modal-pop bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl p-6 sm:p-8 w-full max-w-md border border-slate-200 dark:border-slate-800 shadow-2xl text-center space-y-4"
        >
          <div className="w-12 h-12 mx-auto rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-bold text-base">
              {isAr ? 'تعذّر فتح المهمة' : 'Unable to Open Task'}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">{errMsg}</p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-2">
            <button
              onClick={() => refetch()}
              className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {isAr ? 'إعادة المحاولة' : 'Retry'}
            </button>
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold transition-colors"
            >
              {isAr ? 'إغلاق' : 'Close'}
            </button>
          </div>
        </div>
      </div>,
    );
  }

  if (isLoading || !task || typeof task !== 'object') {
    return renderModal(
      <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
        <div
          ref={dialogRef} role="dialog" aria-modal="true" aria-label={t('common.loading')} tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
          className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl p-8 w-full max-w-4xl space-y-4 border border-slate-200 dark:border-slate-800"
        >
          <div className="flex items-center justify-between">
            <div className="h-6 w-40 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
            <button
              onClick={onClose}
              className="p-2 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="h-10 w-full bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
          <div className="h-32 w-full bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
        </div>
      </div>,
    );
  }

  const safeSubtasks = toSafeArray(task.subtasks);
  const safeOutDeps = toSafeArray(task.outgoingDependencies);
  const safeInDeps = toSafeArray(task.incomingDependencies);
  const safeAssignees = toSafeArray(task.assignees);
  const safeHelpers = toSafeArray(task.helpers);
  const safeTimeEntries = toSafeArray(task.timeEntries);
  const safeTaskLabels = toSafeArray(task.labels);

  const doneStatus = safeStatuses.find((s) => s?.category === 'COMPLETED');
  const todoStatus = safeStatuses.find((s) => s?.category === 'UNSTARTED') || safeStatuses[0];
  const formattedClock = `${String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:${String(elapsedSec % 60).padStart(2, '0')}`;
  const estMinsNum = Number(task.estimatedMinutes) || 0;
  const actMinsNum = Number(task.actualMinutes) || 0;
  const timeProgressPct = estMinsNum > 0 ? Math.min(100, Math.round((actMinsNum / estMinsNum) * 100)) : 0;
  const activeLabelIds: string[] = safeTaskLabels
    .map((tl: any) => tl?.labelId || tl?.label?.id)
    .filter(Boolean);

  return renderModal(
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      onClick={() => (hasUnsavedChanges ? setConfirmDiscard(true) : onClose())}
    >
      <div
        ref={dialogRef} role="dialog" aria-modal="true" aria-label={task.title} tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="tf-modal-pop bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200 dark:border-slate-800"
      >
        {/* Top Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900/90 shrink-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span dir="ltr" className="px-2.5 py-1 rounded-lg bg-brand-600/10 text-brand-700 dark:text-brand-300 font-mono text-xs font-extrabold">
              {task.key || 'TASK'}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
              {isAr ? TASK_TYPE_LABELS_AR[type] || type : TASK_TYPE_LABELS_EN[type] || type}
            </span>
            {task.parentTask?.key && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold">
                <GitBranch className="w-3 h-3" />
                {isAr ? 'فرعية من' : 'Subtask of'} <span dir="ltr" className="font-mono">{task.parentTask.key}</span>
              </span>
            )}
            <span dir="ltr" className="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
              v{task.version ?? 1}
            </span>
            {hasUnsavedChanges && (
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-semibold">
                {isAr ? 'تعديلات غير محفوظة' : 'Unsaved changes'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {hasUnsavedChanges && (
              <button
                onClick={() => updateMut.mutate()}
                disabled={!title.trim() || isDateRangeInvalid || updateMut.isPending}
                className="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {updateMut.isPending ? t('common.loading') : t('task.save')}
              </button>
            )}

            {task.currentUserAccess?.isManager &&
              (confirmArchive ? (
                <div className="flex items-center gap-1.5 bg-red-50 dark:bg-red-950/40 px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900">
                  <span className="text-xs text-red-700 dark:text-red-300 font-semibold">{t('task.deleteConfirm')}</span>
                  <button
                    onClick={() => deleteMut.mutate()}
                    className="px-2 py-0.5 rounded bg-red-600 text-white text-xs font-bold"
                  >
                    {t('common.confirm')}
                  </button>
                  <button
                    onClick={() => setConfirmArchive(false)}
                    className="px-2 py-0.5 rounded text-xs text-slate-600 dark:text-slate-300"
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmArchive(true)}
                  className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                  title={t('project.archive')}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              ))}

            <button
              onClick={() => (hasUnsavedChanges ? setConfirmDiscard(true) : onClose())}
              className="p-2 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900 text-sm flex items-center justify-between gap-2">
              <span>{error}</span>
              <button
                onClick={() => {
                  setError('');
                  void refetch();
                }}
                className="underline font-semibold text-xs shrink-0"
              >
                {t('task.reload')}
              </button>
            </div>
          )}

          <div className="grid lg:grid-cols-12 gap-6">
            {/* Main Left Column (8/12) */}
            <div className="lg:col-span-8 space-y-5">
              {/* Editable Title & Description */}
              <div className="space-y-3">
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t('task.title')}
                  className="w-full text-xl font-extrabold bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-brand-500 rounded-xl px-3 py-2 transition-colors"
                />
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={4}
                  placeholder={isAr ? 'أضف وصفاً تفصيلياً، معايير القبول، أو ملاحظات التنفيذ...' : t('task.description')}
                  className="w-full p-3.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 focus:bg-white dark:focus:bg-slate-900 transition-colors leading-relaxed"
                />
                <div className="flex items-center justify-between">
                  <button
                    onClick={() => updateMut.mutate()}
                    disabled={!title.trim() || !hasUnsavedChanges || isDateRangeInvalid || updateMut.isPending}
                    className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-45 transition-all"
                  >
                    <Save className="w-4 h-4" />
                    {updateMut.isPending ? t('common.loading') : t('task.save')}
                  </button>
                  <span className="text-xs text-slate-400">
                    {isAr ? 'أُنشئت في:' : 'Created:'} {formatLocaleDate(task.createdAt, locale)}
                  </span>
                </div>
              </div>

              {/* Clean Section Tabs */}
              <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 overflow-x-auto">
                {[
                  {
                    id: 'details',
                    label: isAr ? 'المهام الفرعية والتبعيات' : 'Subtasks & Links',
                    icon: FileText,
                    count: safeSubtasks.length + safeOutDeps.length,
                  },
                  { id: 'comments', label: t('task.comments'), icon: MessageSquare, count: comments.length },
                  { id: 'attachments', label: t('task.attachments'), icon: Paperclip, count: attachments.length },
                  { id: 'activity', label: t('workspace.activity'), icon: Activity, count: activity.length },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as any)}
                      className={`px-3.5 py-2.5 text-xs font-bold border-b-2 flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                        active
                          ? 'border-brand-600 text-brand-600 dark:text-brand-400'
                          : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {tab.label}
                      <span dir="ltr" className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: SUBTASKS & DEPENDENCIES */}
              {activeTab === 'details' && (
                <div className="space-y-6 tf-fade-up">
                  {/* Subtasks with Interactive Toggle */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-sm">
                        {t('task.subtasks')} ({task.subtaskProgress?.completed ?? 0}/{task.subtaskProgress?.total ?? 0})
                      </h3>
                      <span dir="ltr" className="text-xs font-bold text-emerald-600">
                        {task.subtaskProgress?.percentage ?? 0}%
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                        style={{ width: `${task.subtaskProgress?.percentage ?? 0}%` }}
                      />
                    </div>
                    <div className="space-y-1.5">
                      {safeSubtasks.length === 0 ? (
                        <p className="text-xs text-slate-400 py-1">{isAr ? 'لا توجد مهام فرعية بعد.' : 'No subtasks yet.'}</p>
                      ) : (
                        safeSubtasks.map((st: any) => {
                          const isDone = st?.status?.category === 'COMPLETED';
                          return (
                            <div
                              key={st.id}
                              className="text-sm px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  const target = isDone ? todoStatus : doneStatus;
                                  if (target?.id) toggleSubtaskMut.mutate({ subId: st.id, targetStatusId: target.id });
                                }}
                                className="flex items-center gap-2.5 min-w-0 text-start"
                              >
                                {isDone ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                ) : (
                                  <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                                )}
                                <span dir="ltr" className="font-mono text-xs text-slate-400 shrink-0">
                                  {st.key}
                                </span>
                                <span className={`truncate ${isDone ? 'line-through text-slate-400' : 'font-medium'}`}>
                                  {st.title}
                                </span>
                              </button>
                              <span className="text-[11px] px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 text-slate-500 font-semibold shrink-0">
                                {translateStatusName(st.status, locale)}
                              </span>
                            </div>
                          );
                        })
                      )}
                    </div>
                    <div className="flex gap-2">
                      <input
                        value={subtaskTitle}
                        onChange={(e) => setSubtaskTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && subtaskTitle.trim()) subtaskMut.mutate();
                        }}
                        placeholder={t('task.addSubtask')}
                        className="flex-1 px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent"
                      />
                      <button
                        disabled={!subtaskTitle.trim() || subtaskMut.isPending}
                        onClick={() => subtaskMut.mutate()}
                        className="px-4 py-2 text-xs font-bold rounded-xl bg-slate-900 dark:bg-slate-700 text-white disabled:opacity-40"
                      >
                        {t('common.add')}
                      </button>
                    </div>
                  </div>

                  {/* Dependencies with Remove Action */}
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                    <h3 className="font-bold text-sm flex items-center gap-1.5">
                      <Link2 className="w-4 h-4 text-brand-600" /> {t('task.dependencies')}
                    </h3>
                    <div className="space-y-1.5">
                      {safeOutDeps.map((d: any) => (
                        <div
                          key={d.id}
                          className="text-xs px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2"
                        >
                          <span className="truncate">
                            <span className="font-bold me-1.5">{translateDependencyType(d.type, locale)}</span>
                            <span dir="ltr" className="font-mono font-semibold me-1">
                              {d.targetTask?.key || '—'}
                            </span>
                            : {d.targetTask?.title || ''}
                          </span>
                          <button
                            onClick={() => removeDepMut.mutate(d.id)}
                            className="text-amber-700 hover:text-red-600 font-bold px-1.5"
                            title={t('common.delete')}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                      {safeInDeps.map((d: any) => (
                        <div
                          key={d.id}
                          className="text-xs px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 flex items-center justify-between gap-2"
                        >
                          <span className="truncate">
                            <span dir="ltr" className="font-mono font-semibold me-1">
                              {d.sourceTask?.key || '—'}
                            </span>
                            ({translateDependencyType(d.type, locale)}) — {d.sourceTask?.title || ''}
                          </span>
                          <button
                            onClick={() => removeDepMut.mutate(d.id)}
                            className="text-red-600 hover:text-red-800 font-bold px-1.5"
                            title={t('common.delete')}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <select
                        value={depType}
                        onChange={(e) => setDepType(e.target.value)}
                        className="px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        <option value="BLOCKS">{translateDependencyType('BLOCKS', locale)}</option>
                        <option value="IS_BLOCKED_BY">{translateDependencyType('IS_BLOCKED_BY', locale)}</option>
                        <option value="RELATES_TO">{translateDependencyType('RELATES_TO', locale)}</option>
                      </select>
                      <select
                        value={depTargetId}
                        onChange={(e) => setDepTargetId(e.target.value)}
                        className="flex-1 min-w-[160px] px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        <option value="">{t('task.selectTask')}</option>
                        {safeAllTasks
                          .filter((tItem) => tItem?.id && tItem.id !== taskId)
                          .map((tItem) => (
                            <option key={tItem.id} value={tItem.id}>
                              {tItem.key} — {tItem.title}
                            </option>
                          ))}
                      </select>
                      <button
                        disabled={!depTargetId || depMut.isPending}
                        onClick={() => depMut.mutate()}
                        className="px-4 py-2 text-xs font-bold rounded-xl bg-slate-900 dark:bg-slate-700 text-white disabled:opacity-40"
                      >
                        {t('task.link')}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: COMMENTS WITH EDIT & DELETE */}
              {activeTab === 'comments' && (
                <div className="space-y-4 tf-fade-up">
                  <div className="space-y-2.5 max-h-72 overflow-y-auto">
                    {comments.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-6">{t('common.empty')}</p>
                    ) : (
                      comments.map((c) => {
                        const isMine = c.authorId === user?.id;
                        const isEditing = editingCommentId === c.id;
                        return (
                          <div key={c.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 text-sm space-y-2">
                            <div className="flex items-center justify-between text-xs text-slate-500">
                              <span className="font-bold text-slate-800 dark:text-slate-100">{c.author?.displayName || '—'}</span>
                              <div className="flex items-center gap-2">
                                <span>{formatLocaleDate(c.createdAt, locale)}</span>
                                {isMine && !isEditing && (
                                  <>
                                    <button
                                      onClick={() => {
                                        setEditingCommentId(c.id);
                                        setEditingCommentText(c.contentText || '');
                                      }}
                                      className="text-brand-600 hover:underline font-semibold"
                                    >
                                      {isAr ? 'تعديل' : 'Edit'}
                                    </button>
                                    <button
                                      onClick={() => deleteCommentMut.mutate(c.id)}
                                      className="text-red-500 hover:underline font-semibold"
                                    >
                                      {t('common.delete')}
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                            {isEditing ? (
                              <div className="flex gap-2">
                                <input
                                  value={editingCommentText}
                                  onChange={(e) => setEditingCommentText(e.target.value)}
                                  className="flex-1 px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                />
                                <button
                                  onClick={() => editCommentMut.mutate({ id: c.id, content: editingCommentText })}
                                  className="px-3 py-1 text-xs rounded-lg bg-brand-600 text-white font-semibold"
                                >
                                  {t('common.confirm')}
                                </button>
                                <button
                                  onClick={() => setEditingCommentId(null)}
                                  className="px-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700"
                                >
                                  {t('common.cancel')}
                                </button>
                              </div>
                            ) : (
                              <div className="leading-relaxed" dangerouslySetInnerHTML={{ __html: c.contentHtml || '' }} />
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && commentText.trim()) commentMut.mutate();
                      }}
                      placeholder={t('task.commentPlaceholder')}
                      className="flex-1 px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent"
                    />
                    <button
                      disabled={!commentText.trim() || commentMut.isPending}
                      onClick={() => commentMut.mutate()}
                      className="px-4 py-2.5 text-sm rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold disabled:opacity-40"
                    >
                      {t('task.send')}
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 3: DRAG-AND-DROP ATTACHMENTS */}
              {activeTab === 'attachments' && (
                <div className="space-y-4 tf-fade-up">
                  <label
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingFile(true);
                    }}
                    onDragLeave={() => setIsDraggingFile(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDraggingFile(false);
                      const f = e.dataTransfer.files?.[0];
                      if (f) uploadFile(f);
                    }}
                    className={`block p-6 rounded-xl border-2 border-dashed text-center cursor-pointer transition-colors ${
                      isDraggingFile
                        ? 'border-brand-500 bg-brand-50/50 dark:bg-brand-950/30'
                        : 'border-slate-200 dark:border-slate-700 hover:border-brand-400'
                    }`}
                  >
                    <Upload className="w-6 h-6 mx-auto text-brand-600 mb-2" />
                    <div className="text-sm font-semibold">
                      {isAr ? 'اسحب الملف وأفلته هنا أو انقر للاختيار' : 'Drag & drop a file here, or click to browse'}
                    </div>
                    <div className="text-xs text-slate-400 mt-1">PNG, JPG, PDF, DOCX, XLSX, TXT, CSV, ZIP</div>
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) uploadFile(f);
                      }}
                    />
                  </label>

                  <div className="space-y-2">
                    {attachments.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-4">{t('common.empty')}</p>
                    ) : (
                      attachments.map((att) => (
                        <div
                          key={att.id}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                        >
                          <a
                            href={att.downloadUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sm font-medium text-brand-600 hover:underline truncate"
                          >
                            {att.originalName}
                          </a>
                          <div className="flex items-center gap-3 shrink-0 text-xs text-slate-400">
                            <span dir="ltr">
                              {Math.max(1, Math.round((Number(att.sizeBytes) || 0) / 1024))} {isAr ? 'ك.ب' : 'KB'}
                            </span>
                            <button
                              onClick={() => deleteAttachmentMut.mutate(att.id)}
                              className="text-red-500 hover:text-red-700 font-semibold"
                            >
                              {t('common.delete')}
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* TAB 4: TASK ACTIVITY LOG */}
              {activeTab === 'activity' && (
                <div className="space-y-2.5 max-h-72 overflow-y-auto tf-fade-up">
                  {activity.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">{t('common.empty')}</p>
                  ) : (
                    activity.map((a) => (
                      <div
                        key={a.id}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs flex items-center justify-between gap-2"
                      >
                        <div>
                          <span className="font-bold">{a.actor?.displayName || (isAr ? 'النظام' : 'System')}</span>{' '}
                          <span className="text-slate-600 dark:text-slate-300">{translateActivityAction(a.action || '', locale)}</span>
                        </div>
                        <span className="text-slate-400 shrink-0">{formatLocaleDate(a.createdAt, locale)}</span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Right Sidebar Metadata Column (4/12) */}
            <div className="lg:col-span-4 space-y-4 text-sm">
              {/* Status, Type, Priority, Dates, Milestone Card */}
              <div className="p-4 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">{t('task.status')}</label>
                  <select
                    value={task.statusId || ''}
                    onChange={(e) => statusMut.mutate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium"
                  >
                    {safeStatuses.map((s) => (
                      <option key={s.id} value={s.id}>
                        {translateStatusName(s, locale)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">{t('task.priority')}</label>
                    <select
                      value={priority}
                      onChange={(e) => setPriority(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                    >
                      <option value="LOW">{t('priorities.LOW')}</option>
                      <option value="MEDIUM">{t('priorities.MEDIUM')}</option>
                      <option value="HIGH">{t('priorities.HIGH')}</option>
                      <option value="URGENT">{t('priorities.URGENT')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">{t('task.type')}</label>
                    <select
                      value={type}
                      onChange={(e) => setType(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                    >
                      {Object.keys(TASK_TYPE_LABELS_AR).map((k) => (
                        <option key={k} value={k}>
                          {isAr ? TASK_TYPE_LABELS_AR[k] : TASK_TYPE_LABELS_EN[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">{t('task.startDate')}</label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className={`w-full px-2.5 py-1.5 rounded-xl border bg-white dark:bg-slate-900 text-xs ${
                        isDateRangeInvalid ? 'border-red-500' : 'border-slate-200 dark:border-slate-700'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">{t('task.dueDate')}</label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className={`w-full px-2.5 py-1.5 rounded-xl border bg-white dark:bg-slate-900 text-xs ${
                        isDateRangeInvalid ? 'border-red-500' : 'border-slate-200 dark:border-slate-700'
                      }`}
                    />
                  </div>
                </div>
                {isDateRangeInvalid && (
                  <p className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                    {isAr
                      ? 'تاريخ البداية لا يمكن أن يكون بعد تاريخ الاستحقاق.'
                      : 'Start date cannot be after due date.'}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1 flex items-center gap-1">
                      <Flag className="w-3 h-3" /> {t('project.milestones')}
                    </label>
                    <select
                      value={milestoneId}
                      onChange={(e) => setMilestoneId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    >
                      <option value="">{isAr ? 'بدون معلم' : 'None'}</option>
                      {milestones.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">
                      {isAr ? 'الوقت المقدر (د)' : 'Est. (mins)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={estimatedMinutes}
                      onChange={(e) => setEstimatedMinutes(e.target.value)}
                      placeholder="120"
                      className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Labels / Tags Selector */}
              {workspaceLabels.length > 0 && (
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="font-bold text-xs flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-brand-600" />
                    {isAr ? 'التصنيفات' : 'Labels'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {workspaceLabels.map((lbl: any) => {
                      const active = activeLabelIds.includes(lbl.id);
                      return (
                        <button
                          key={lbl.id}
                          type="button"
                          disabled={labelsMut.isPending}
                          onClick={() => {
                            const nextIds = active
                              ? activeLabelIds.filter((id) => id !== lbl.id)
                              : [...activeLabelIds, lbl.id];
                            labelsMut.mutate(nextIds);
                          }}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all inline-flex items-center gap-1.5 ${
                            active
                              ? 'text-white shadow-sm'
                              : 'bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'
                          }`}
                          style={
                            active
                              ? { backgroundColor: lbl.color || '#4f46e5', borderColor: lbl.color || '#4f46e5' }
                              : undefined
                          }
                        >
                          {!active && (
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: lbl.color || '#4f46e5' }}
                            />
                          )}
                          {lbl.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Assigned Task Owners (Project Manager Control) */}
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="font-bold text-xs flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-brand-600" /> {t('task.assignees')}
                  </span>
                  {!task.currentUserAccess?.isManager && (
                    <span className="text-[10px] text-slate-400">{isAr ? 'بصلاحية القائد فقط' : 'Manager only'}</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {workspaceMembers.map((m: any) => {
                    const assigned = safeAssignees.some((a: any) => a?.userId === m.user.id);
                    const canManageAssignees = Boolean(task.currentUserAccess?.isManager);
                    return (
                      <button
                        key={m.user.id}
                        type="button"
                        disabled={!canManageAssignees || assigneesMut.isPending}
                        onClick={() => {
                          const currentIds: string[] = safeAssignees.map((a: any) => a.userId).filter(Boolean);
                          const nextIds = assigned
                            ? currentIds.filter((id) => id !== m.user.id)
                            : [...currentIds, m.user.id];
                          assigneesMut.mutate(nextIds);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                          assigned
                            ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'
                        } disabled:opacity-60`}
                      >
                        {m.user.displayName}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Authorized Helpers (Task Owner / PM Delegation) */}
              <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2.5">
                <div className="font-bold text-xs flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="w-4 h-4" /> {t('task.helpers')}
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">{t('task.helperHint')}</p>
                <div className="space-y-1.5">
                  {safeHelpers.map((h: any) => (
                    <div
                      key={h.userId}
                      className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                    >
                      <span className="truncate font-semibold">{h.user?.displayName || '—'}</span>
                      {(task.currentUserAccess?.isManager || task.currentUserAccess?.isAssignee) && (
                        <button
                          onClick={() => removeHelperMut.mutate(h.userId)}
                          className="text-red-500 hover:text-red-700 text-[11px] font-bold"
                        >
                          {t('common.delete')}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {(task.currentUserAccess?.isManager || task.currentUserAccess?.isAssignee) && (
                  <div className="flex gap-1.5 pt-1">
                    <select
                      value={selectedHelperId}
                      onChange={(e) => setSelectedHelperId(e.target.value)}
                      className="flex-1 min-w-0 px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="">{t('task.selectAssignee')}</option>
                      {workspaceMembers
                        .filter(
                          (m: any) =>
                            !safeAssignees.some((a: any) => a?.userId === m.user.id) &&
                            !safeHelpers.some((h: any) => h?.userId === m.user.id),
                        )
                        .map((m: any) => (
                          <option key={m.user.id} value={m.user.id}>
                            {m.user.displayName}
                          </option>
                        ))}
                    </select>
                    <button
                      disabled={!selectedHelperId || addHelperMut.isPending}
                      onClick={() => addHelperMut.mutate(selectedHelperId)}
                      className="px-2.5 py-1.5 text-xs rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1 disabled:opacity-50 shrink-0"
                    >
                      <UserPlus className="w-3.5 h-3.5" /> {t('task.addHelper')}
                    </button>
                  </div>
                )}
              </div>

              {/* Time Tracking with Live Clock + Progress Bar + History */}
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between font-bold text-xs">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-brand-600" /> {t('task.timeTracking')}
                  </span>
                  <span dir="ltr" className="text-slate-600 dark:text-slate-300">
                    {actMinsNum} / {estMinsNum || '—'} {isAr ? 'د' : 'm'}
                  </span>
                </div>
                {estMinsNum > 0 && (
                  <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${actMinsNum > estMinsNum ? 'bg-red-500' : 'bg-brand-600'}`}
                      style={{ width: `${timeProgressPct}%` }}
                    />
                  </div>
                )}
                {activeTimer ? (
                  <button
                    onClick={() => stopTimerMut.mutate(activeTimer.id)}
                    className="w-full py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm"
                  >
                    <Square className="w-3.5 h-3.5" /> {t('task.stopTimer')} (<span dir="ltr">{formattedClock}</span>)
                  </button>
                ) : (
                  <button
                    onClick={() => startTimerMut.mutate()}
                    className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm"
                  >
                    <Play className="w-3.5 h-3.5" /> {t('task.startTimer')}
                  </button>
                )}
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min={1}
                    value={manualMins}
                    onChange={(e) => setManualMins(e.target.value)}
                    className="w-16 px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent"
                  />
                  <input
                    value={manualDesc}
                    onChange={(e) => setManualDesc(e.target.value)}
                    placeholder={isAr ? 'ملاحظة (اختياري)' : 'Note'}
                    className="flex-1 min-w-0 px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent"
                  />
                  <button
                    onClick={() => manualTimeMut.mutate()}
                    className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-bold shrink-0"
                  >
                    +
                  </button>
                </div>

                {safeTimeEntries.length > 0 && (
                  <div className="space-y-1 max-h-28 overflow-y-auto pt-1 border-t border-slate-100 dark:border-slate-800">
                    {safeTimeEntries.slice(0, 5).map((te: any) => (
                      <div key={te.id} className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="truncate">
                          {te.user?.displayName || '—'} • <strong dir="ltr">{te.durationMinutes}{isAr ? 'د' : 'm'}</strong>
                          {te.description ? ` — ${te.description}` : ''}
                        </span>
                        {te.userId === user?.id && !te.isRunning && (
                          <button onClick={() => deleteTimeMut.mutate(te.id)} className="text-red-400 hover:text-red-600 px-1">
                            ×
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Save & Exit Footer Bar */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 shrink-0">
          {confirmDiscard ? (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full bg-amber-50 dark:bg-amber-950/40 px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-900">
              <span className="text-xs font-bold text-amber-800 dark:text-amber-300">
                {isAr ? 'لديك تعديلات غير محفوظة — ماذا تريد أن تفعل؟' : 'You have unsaved changes.'}
              </span>
              <div className="flex gap-2">
                <button
                  disabled={!title.trim() || isDateRangeInvalid || hasConflict || updateMut.isPending}
                  onClick={() => updateMut.mutate(undefined, { onSuccess: onClose })}
                  className="px-3 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-bold disabled:opacity-45"
                >
                  {isAr ? 'حفظ وإغلاق' : 'Save & Close'}
                </button>
                <button
                  onClick={onClose}
                  className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold"
                >
                  {isAr ? 'تجاهل وإغلاق' : 'Discard'}
                </button>
                <button
                  onClick={() => setConfirmDiscard(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold"
                >
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <>
              <span className="text-xs text-slate-500">
                {hasUnsavedChanges
                  ? isAr
                    ? 'توجد تعديلات غير محفوظة'
                    : 'Unsaved changes'
                  : isAr
                    ? 'جميع التغييرات محفوظة'
                    : 'All changes saved'}
              </span>
              <div className="flex items-center gap-2">
                {hasConflict && (
                  <button onClick={() => { setDraftFromTask(task); setError(''); }} className="text-xs text-brand-600 underline">
                    {isAr ? 'تجاهل المسودة وتحميل النسخة الأحدث' : 'Discard draft and load latest version'}
                  </button>
                )}
                <button
                  onClick={() => (hasUnsavedChanges ? setConfirmDiscard(true) : onClose())}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold transition-colors"
                >
                  {isAr ? 'إغلاق' : 'Close'}
                </button>
                <button
                  onClick={() => updateMut.mutate()}
                  disabled={!title.trim() || !hasUnsavedChanges || hasConflict || isDateRangeInvalid || updateMut.isPending}
                  className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45 transition-colors shadow-sm"
                >
                  <Save className="w-3.5 h-3.5" />
                  {updateMut.isPending ? t('common.loading') : t('task.save')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
  );
}
