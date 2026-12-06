import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Download, Shield, Users } from 'lucide-react';
import { api } from '../lib/api';
import { formatLocaleDate, translateStatusName } from '../i18n';
import { useAppStore } from '../store/app.store';
import { toast } from '../components/ToastProvider';

function CompletionRing({ percentage, label }: { percentage: number; label: string }) {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, percentage || 0));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative w-32 h-32">
        <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90">
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="12"
            className="text-slate-100 dark:text-slate-800"
          />
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            stroke="#10b981"
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span dir="ltr" className="text-2xl font-extrabold text-slate-900 dark:text-white">
            {clamped}%
          </span>
        </div>
      </div>
      <span className="text-xs font-semibold text-slate-500 mt-2">{label}</span>
    </div>
  );
}

export function ReportsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { activeWorkspaceId: workspaceId, locale } = useAppStore();
  const isAr = locale === 'ar';

  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [mineOnly, setMineOnly] = useState(false);

  const { data: projects = [] } = useQuery<any[]>({
    queryKey: ['projects', workspaceId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/projects`),
    enabled: Boolean(workspaceId),
  });

  const { data: wsAnalytics, isLoading: loadingWs } = useQuery<any>({
    queryKey: ['analytics', 'workspace', workspaceId, mineOnly],
    queryFn: () => api.get(`/workspaces/${workspaceId}/analytics?mineOnly=${mineOnly}`),
    enabled: Boolean(workspaceId) && !selectedProjectId,
  });

  const { data: projectReport, isLoading: loadingProj } = useQuery<any>({
    queryKey: ['analytics', 'project', selectedProjectId, mineOnly],
    queryFn: () => api.get(`/projects/${selectedProjectId}/reports?mineOnly=${mineOnly}`),
    enabled: Boolean(selectedProjectId),
  });

  const active = selectedProjectId ? projectReport : wsAnalytics;
  const isLoading = selectedProjectId ? loadingProj : loadingWs;

  const priorityColors: Record<string, string> = {
    URGENT: '#ef4444',
    HIGH: '#f59e0b',
    MEDIUM: '#4f46e5',
    LOW: '#64748b',
  };

  const estMin = active?.summary?.estimatedMinutes || 0;
  const actMin = active?.summary?.actualMinutes || 0;
  const timeRatio = estMin > 0 ? Math.min(100, Math.round((actMin / estMin) * 100)) : 0;
  const isPersonal = active?.scope === 'PERSONAL';

  const handleExportCsv = async () => {
    if (!selectedProjectId) return;
    try {
      const csv = await api.get<string>(`/projects/${selectedProjectId}/reports/export.csv`);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `report-${selectedProjectId.slice(0, 8)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(t('project.exportCsv'));
    } catch (err: any) {
      toast.error(err.message || 'Export failed');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold">{t('nav.reports')}</h1>
          {active && (
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-brand-50 dark:bg-brand-600/20 text-brand-700 dark:text-brand-300">
              {isPersonal ? <Shield className="w-3.5 h-3.5" /> : <Users className="w-3.5 h-3.5" />}
              {isPersonal
                ? isAr
                  ? 'نطاق التقرير: تقاريرك ومهامك الشخصية فقط'
                  : 'Scope: Your Personal Tasks & Analytics Only'
                : isAr
                  ? 'نطاق التقرير: تحليلات الفريق بالكامل'
                  : 'Scope: Full Team Analytics'}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {active?.canToggleTeamScope && (
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 text-xs font-bold">
              <button
                onClick={() => setMineOnly(false)}
                className={`px-3 py-1.5 rounded-lg transition-colors ${!mineOnly ? 'bg-brand-600 text-white' : 'text-slate-500'}`}
              >
                {isAr ? 'تقرير الفريق' : 'Team'}
              </button>
              <button
                onClick={() => setMineOnly(true)}
                className={`px-3 py-1.5 rounded-lg transition-colors ${mineOnly ? 'bg-brand-600 text-white' : 'text-slate-500'}`}
              >
                {isAr ? 'تقاريري فقط' : 'My Reports'}
              </button>
            </div>
          )}

          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium"
          >
            <option value="">{t('reports.workspaceWide')}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.key} — {p.name}
              </option>
            ))}
          </select>

          {selectedProjectId && (
            <button
              onClick={handleExportCsv}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> {t('project.exportCsv')}
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
          ))}
        </div>
      ) : active ? (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs font-medium text-slate-500">{t('reports.completionRate')}</div>
              <div dir="ltr" className="text-2xl font-extrabold text-emerald-600 mt-1 text-start">
                {active.summary.completionRate}%
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs font-medium text-slate-500">{t('reports.totalCompleted')}</div>
              <div dir="ltr" className="text-2xl font-extrabold mt-1 text-start">
                {active.summary.completedTasks} / {active.summary.totalTasks}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs font-medium text-slate-500">{t('reports.estVsActual')}</div>
              <div dir="ltr" className="text-xl font-extrabold mt-1 text-start">
                {estMin}{isAr ? ' د' : 'm'} / {actMin}{isAr ? ' د' : 'm'}
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 mt-2 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${actMin > estMin && estMin > 0 ? 'bg-red-500' : 'bg-brand-600'}`}
                  style={{ width: `${timeRatio}%` }}
                />
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs font-medium text-slate-500">{t('reports.avgCycleTime')}</div>
              <div dir="ltr" className="text-2xl font-extrabold mt-1 text-start">
                {active.summary.averageCycleTimeHours !== undefined
                  ? `${active.summary.averageCycleTimeHours}${isAr ? ' س' : 'h'}`
                  : '—'}
              </div>
            </div>
          </div>

          {/* 3-Column Visual Charts */}
          <div className="grid lg:grid-cols-3 gap-6">
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center">
              <div className="flex flex-col items-center gap-4 w-full">
                <CompletionRing percentage={active.summary.completionRate} label={t('reports.completionRate')} />
                <div className="grid grid-cols-3 gap-2 w-full text-center text-xs pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <div dir="ltr" className="font-extrabold text-emerald-600 text-base">
                      {active.summary.completedTasks}
                    </div>
                    <div className="text-slate-400">{isAr ? 'مكتملة' : 'Done'}</div>
                  </div>
                  <div>
                    <div dir="ltr" className="font-extrabold text-amber-600 text-base">
                      {active.summary.inProgressTasks}
                    </div>
                    <div className="text-slate-400">{isAr ? 'قيد التنفيذ' : 'Active'}</div>
                  </div>
                  <div>
                    <div dir="ltr" className="font-extrabold text-red-600 text-base">
                      {active.summary.overdueTasks}
                    </div>
                    <div className="text-slate-400">{isAr ? 'متأخرة' : 'Overdue'}</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Priority Distribution */}
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3.5">
              <h2 className="font-bold text-sm">{t('reports.tasksByPriority')}</h2>
              {Object.entries(active.tasksByPriority || {}).map(([prio, count]) => {
                const pct = active.summary.totalTasks
                  ? Number(((Number(count) / active.summary.totalTasks) * 100).toFixed(1))
                  : 0;
                return (
                  <div key={prio} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold">
                      <span>{t(`priorities.${prio}`, { defaultValue: prio })}</span>
                      <span dir="ltr">
                        {String(count)} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${pct}%`, backgroundColor: priorityColors[prio] || '#4f46e5' }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Status Distribution */}
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3.5">
              <h2 className="font-bold text-sm">{t('reports.tasksByStatus')}</h2>
              {(active.tasksByStatus || []).length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">{t('common.empty')}</p>
              ) : (
                <div className="space-y-2.5">
                  {active.tasksByStatus.map((st: any) => {
                    const pct = active.summary.totalTasks
                      ? Number(((st.count / active.summary.totalTasks) * 100).toFixed(1))
                      : 0;
                    return (
                      <div key={st.statusId} className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: st.color }} />
                            {translateStatusName(st, locale)}
                          </span>
                          <span dir="ltr">
                            {st.count} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${pct}%`, backgroundColor: st.color }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Table: Personal Tasks Breakdown OR Team Workload */}
          {isPersonal ? (
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <h2 className="font-bold text-sm">
                {isAr ? 'مهامي المشمولة في هذا التقرير' : 'My Tasks Included in This Report'} ({active.myTasks?.length || 0})
              </h2>
              {(active.myTasks || []).length === 0 ? (
                <p className="text-sm text-slate-400 py-4 text-center">
                  {isAr ? 'لا توجد مهام مسندة إليك في هذا النطاق بعد.' : 'No tasks assigned to you in this scope yet.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                        <th className="py-2 text-start">{t('task.key')}</th>
                        <th className="py-2 text-start">{t('task.title')}</th>
                        <th className="py-2 text-start">{t('task.status')}</th>
                        <th className="py-2 text-start">{t('task.priority')}</th>
                        <th className="py-2 text-end">{t('task.dueDate')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                      {active.myTasks.map((tk: any) => (
                        <tr
                          key={tk.id}
                          onClick={() => selectedProjectId && navigate(`/app/projects/${selectedProjectId}?task=${tk.id}`)}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                        >
                          <td dir="ltr" className="py-2.5 font-mono text-xs text-brand-600 text-start">
                            {tk.key}
                          </td>
                          <td className="py-2.5 font-medium">{tk.title}</td>
                          <td className="py-2.5 text-xs">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: tk.status?.color }} />
                              {translateStatusName(tk.status, locale)}
                            </span>
                          </td>
                          <td className="py-2.5 text-xs font-semibold">
                            {t(`priorities.${tk.priority}`, { defaultValue: tk.priority })}
                          </td>
                          <td className="py-2.5 text-xs text-slate-500 text-end">
                            {formatLocaleDate(tk.dueDate, locale)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <h2 className="font-bold text-sm">{t('reports.workloadByMember')}</h2>
              {(active.workloadByMember || []).length === 0 ? (
                <p className="text-sm text-slate-500">{t('reports.noAssignedTasks')}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                        <th className="py-2 text-start">{t('reports.member')}</th>
                        <th className="py-2 text-end">{t('reports.assigned')}</th>
                        <th className="py-2 text-end">{t('reports.completed')}</th>
                        <th className="py-2 text-end w-44">{t('reports.progress')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {active.workloadByMember.map((m: any) => {
                        const pct = m.total > 0 ? Number(((m.completed / m.total) * 100).toFixed(1)) : 0;
                        return (
                          <tr key={m.userId} className="border-b border-slate-100 dark:border-slate-800/60">
                            <td className="py-2.5 font-medium">{m.displayName}</td>
                            <td dir="ltr" className="py-2.5 text-end">
                              {m.total}
                            </td>
                            <td dir="ltr" className="py-2.5 text-end text-emerald-600 font-semibold">
                              {m.completed}
                            </td>
                            <td className="py-2.5">
                              <div className="flex items-center justify-end gap-2">
                                <div className="w-24 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                                </div>
                                <span dir="ltr" className="text-xs font-semibold w-11 text-end">
                                  {pct}%
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
