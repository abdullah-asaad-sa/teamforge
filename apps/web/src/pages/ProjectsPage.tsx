import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Lock, Plus, Users } from 'lucide-react';
import { api } from '../lib/api';
import { useAppStore } from '../store/app.store';
import { toast } from '../components/ToastProvider';

export function ProjectsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', key: '', description: '', visibility: 'WORKSPACE', priority: 'MEDIUM' });
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowCreate(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const { data: projects = [], isLoading } = useQuery<any[]>({
    queryKey: ['projects', workspaceId, search],
    queryFn: () =>
      api.get(`/workspaces/${workspaceId}/projects${search ? `?search=${encodeURIComponent(search)}` : ''}`),
    enabled: Boolean(workspaceId),
  });

  const createMut = useMutation({
    mutationFn: () => api.post(`/workspaces/${workspaceId}/projects`, form),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      toast.success(form.name);
      setShowCreate(false);
      setForm({ name: '', key: '', description: '', visibility: 'WORKSPACE', priority: 'MEDIUM' });
      setError('');
    },
    onError: (err: any) => setError(err.message || 'Failed to create project'),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('nav.projects')}</h1>
        <div className="flex items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('project.filterPlaceholder')}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
          />
          <button
            onClick={() => setShowCreate(true)}
            className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" /> {t('project.create')}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-36 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div className="p-10 text-center bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500">
          {t('common.empty')}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {projects.map((p) => (
            <Link
              key={p.id}
              to={`/app/projects/${p.id}`}
              className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-brand-500 hover:shadow-sm transition-all space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span dir="ltr" className="inline-block text-xs font-mono font-bold text-brand-600">{p.key}</span>
                  <h2 className="font-semibold text-base mt-0.5 truncate">{p.name}</h2>
                </div>
                <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                  {p.visibility === 'PRIVATE' ? <Lock className="w-3 h-3" /> : <Users className="w-3 h-3" />}
                  {p.visibility === 'PRIVATE' ? t('project.private') : t('project.workspaceVisible')}
                </span>
              </div>
              {p.description && <p className="text-xs text-slate-500 line-clamp-2">{p.description}</p>}
              <div className="space-y-1.5 pt-1">
                <div className="flex justify-between text-xs text-slate-500">
                  <span>{t('project.tasksCount', { count: p._count?.tasks ?? 0 })}</span>
                  <span dir="ltr" className="font-semibold">{p.progress}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-brand-600 transition-all duration-300" style={{ width: `${p.progress}%` }} />
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {showCreate && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          onClick={() => setShowCreate(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-xl shadow-xl w-full max-w-md p-5 space-y-4 border border-slate-200 dark:border-slate-800"
          >
            <h2 className="text-lg font-bold">{t('project.create')}</h2>
            {error && <div className="p-2.5 text-xs rounded-lg bg-red-50 text-red-700">{error}</div>}
            <div className="space-y-3">
              <input
                type="text"
                autoFocus
                placeholder={t('project.namePlaceholder')}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
              />
              <input
                type="text"
                dir="ltr"
                placeholder={t('project.keyPlaceholder')}
                value={form.key}
                onChange={(e) => setForm({ ...form, key: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono"
              />
              <textarea
                placeholder={t('project.descPlaceholder')}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
                rows={3}
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={form.visibility}
                  onChange={(e) => setForm({ ...form, visibility: e.target.value })}
                  className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="WORKSPACE">{t('project.workspaceVisible')}</option>
                  <option value="PRIVATE">{t('project.private')}</option>
                </select>
                <select
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}
                  className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="LOW">{t('priorities.LOW')}</option>
                  <option value="MEDIUM">{t('priorities.MEDIUM')}</option>
                  <option value="HIGH">{t('priorities.HIGH')}</option>
                  <option value="URGENT">{t('priorities.URGENT')}</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700">
                {t('common.cancel')}
              </button>
              <button
                onClick={() => createMut.mutate()}
                disabled={!form.name || !form.key || createMut.isPending}
                className="px-4 py-1.5 text-sm rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-medium disabled:opacity-50"
              >
                {t('common.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
