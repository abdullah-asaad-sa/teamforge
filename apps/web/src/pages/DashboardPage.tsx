import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, Clock, FolderKanban } from 'lucide-react';
import { api } from '../lib/api';
import { formatLocaleDate, translateActivityAction } from '../i18n';
import { useAppStore } from '../store/app.store';

export function DashboardPage() {
  const { t } = useTranslation();
  const { activeWorkspaceId: workspaceId, locale } = useAppStore();

  const { data: analytics, isLoading } = useQuery<any>({
    queryKey: ['analytics', 'workspace', workspaceId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/analytics`),
    enabled: Boolean(workspaceId),
  });

  const { data: projects = [] } = useQuery<any[]>({
    queryKey: ['projects', workspaceId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/projects`),
    enabled: Boolean(workspaceId),
  });

  const { data: activity = [] } = useQuery<any[]>({
    queryKey: ['activity', workspaceId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/activity?limit=12`),
    enabled: Boolean(workspaceId),
  });

  if (!workspaceId) {
    return (
      <div className="p-8 text-center bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
        <p className="text-slate-500">{t('dashboard.selectWorkspacePrompt')}</p>
      </div>
    );
  }

  const s = analytics?.summary;
  const kpis = [
    { label: t('dashboard.totalProjects'), value: s?.projectsCount ?? 0, icon: FolderKanban, tone: 'text-brand-600', bg: 'bg-brand-50 dark:bg-brand-600/15' },
    { label: t('dashboard.completedTasks'), value: `${s?.completedTasks ?? 0} / ${s?.totalTasks ?? 0}`, icon: CheckCircle2, tone: 'text-emerald-600', bg: 'bg-emerald-50 dark:bg-emerald-600/15' },
    { label: t('dashboard.inProgress'), value: s?.inProgressTasks ?? 0, icon: Clock, tone: 'text-amber-600', bg: 'bg-amber-50 dark:bg-amber-600/15' },
    { label: t('dashboard.overdueTasks'), value: s?.overdueTasks ?? 0, icon: AlertTriangle, tone: 'text-red-600', bg: 'bg-red-50 dark:bg-red-600/15' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('nav.dashboard')}</h1>
        <Link to="/app/projects" className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium transition-colors">
          {t('project.create')}
        </Link>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div
              key={k.label}
              className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>{k.label}</span>
                <span className={`p-1.5 rounded-lg ${k.bg}`}>
                  <Icon className={`w-4 h-4 ${k.tone}`} />
                </span>
              </div>
              {isLoading ? (
                <div className="h-7 w-16 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
              ) : (
                <div dir="ltr" className="text-2xl font-bold text-start">{k.value}</div>
              )}
            </div>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{t('nav.projects')}</h2>
            <Link to="/app/projects" className="text-xs text-brand-600 font-medium hover:underline">
              {t('dashboard.viewAll')}
            </Link>
          </div>
          {projects.length === 0 ? (
            <p className="text-sm text-slate-500">{t('common.empty')}</p>
          ) : (
            <div className="space-y-3">
              {projects.map((p) => (
                <Link
                  key={p.id}
                  to={`/app/projects/${p.id}`}
                  className="block p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-brand-500 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="font-medium truncate">
                      <span dir="ltr" className="inline-block font-mono text-xs text-brand-600 me-2">{p.key}</span>
                      {p.name}
                    </div>
                    <span dir="ltr" className="text-xs font-semibold text-slate-500 shrink-0">{p.progress}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-brand-600 rounded-full transition-all duration-300"
                      style={{ width: `${p.progress}%` }}
                    />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <h2 className="font-semibold">{t('workspace.activity')}</h2>
          <div className="space-y-3 max-h-96 overflow-y-auto">
            {activity.length === 0 ? (
              <p className="text-sm text-slate-500">{t('common.empty')}</p>
            ) : (
              activity.map((a) => (
                <div key={a.id} className="text-xs border-b border-slate-100 dark:border-slate-800 pb-2.5">
                  <span className="font-semibold">{a.actor?.displayName || (locale === 'ar' ? 'النظام' : 'System')}</span>{' '}
                  <span className="text-slate-500">{translateActivityAction(a.action, locale)}</span>
                  <div className="text-[11px] text-slate-400 mt-0.5">{formatLocaleDate(a.createdAt, locale)}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
