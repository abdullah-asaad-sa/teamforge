import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { formatLocaleDate, translateInviteStatus } from '../i18n';
import { useAppStore } from '../store/app.store';
import { toast } from '../components/ToastProvider';

export function WorkspaceSettingsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { activeWorkspaceId: workspaceId, locale } = useAppStore();
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('MEMBER');

  const { data: members = [] } = useQuery<any[]>({
    queryKey: ['members', workspaceId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/members`),
    enabled: Boolean(workspaceId),
  });

  const { data: invitations = [] } = useQuery<any[]>({
    queryKey: ['invitations', workspaceId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/invitations`),
    enabled: Boolean(workspaceId),
  });

  const inviteMut = useMutation({
    mutationFn: () => api.post(`/workspaces/${workspaceId}/invitations`, { email: inviteEmail.trim(), role: inviteRole }),
    onSuccess: () => {
      setInviteEmail('');
      toast.success(t('workspace.inviteSent'));
      queryClient.invalidateQueries({ queryKey: ['invitations', workspaceId] });
    },
    onError: (err: any) => toast.error(err.message || 'Failed to invite'),
  });

  const revokeMut = useMutation({
    mutationFn: (id: string) => api.delete(`/workspaces/${workspaceId}/invitations/${id}`),
    onSuccess: () => {
      toast.info(t('workspace.revoke'));
      queryClient.invalidateQueries({ queryKey: ['invitations', workspaceId] });
    },
  });

  return (
    <div className="space-y-6 max-w-4xl">
      <h1 className="text-2xl font-bold">{t('nav.settings')}</h1>

      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <h2 className="font-semibold">{t('workspace.inviteMember')}</h2>
        <div className="flex flex-wrap gap-2">
          <input
            type="email"
            dir="ltr"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder={t('workspace.invitePlaceholder')}
            className="flex-1 min-w-[200px] px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
          />
          <select
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="MEMBER">{t('roles.MEMBER')}</option>
            <option value="ADMIN">{t('roles.ADMIN')}</option>
          </select>
          <button
            disabled={!inviteEmail.trim() || inviteMut.isPending}
            onClick={() => inviteMut.mutate()}
            className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium disabled:opacity-50"
          >
            {t('workspace.sendInvite')}
          </button>
        </div>
      </div>

      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <h2 className="font-semibold">
          {t('workspace.members')} ({members.length})
        </h2>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {members.map((m) => (
            <div key={m.id} className="py-2.5 flex items-center justify-between text-sm">
              <div>
                <div className="font-medium">{m.user.displayName}</div>
                <div dir="ltr" className="text-xs text-slate-500 text-start">
                  {m.user.email}
                </div>
              </div>
              <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-slate-100 dark:bg-slate-800">
                {t(`roles.${m.role}`, { defaultValue: m.role })}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <h2 className="font-semibold">
          {t('workspace.invitations')} ({invitations.length})
        </h2>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {invitations.length === 0 ? (
            <p className="text-sm text-slate-500 py-2">{t('common.empty')}</p>
          ) : (
            invitations.map((inv) => (
              <div key={inv.id} className="py-2.5 flex items-center justify-between text-sm">
                <div>
                  <div dir="ltr" className="font-medium text-start">
                    {inv.email}
                  </div>
                  <div className="text-xs text-slate-500">
                    {t(`roles.${inv.role}`, { defaultValue: inv.role })} • {translateInviteStatus(inv.status, locale)}
                  </div>
                </div>
                {inv.status === 'PENDING' && (
                  <button
                    onClick={() => revokeMut.mutate(inv.id)}
                    className="text-xs text-red-600 hover:underline font-medium"
                  >
                    {t('workspace.revoke')}
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function NotificationsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const locale = useAppStore((s) => s.locale);
  const queryClient = useQueryClient();

  const { data } = useQuery<{ items: any[]; unreadCount: number }>({
    queryKey: ['notifications'],
    queryFn: () => api.get('/notifications'),
  });

  const readMut = useMutation({
    mutationFn: (id: string) => api.patch(`/notifications/${id}/read`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const readAllMut = useMutation({
    mutationFn: () => api.patch('/notifications/read-all'),
    onSuccess: () => {
      toast.success(t('notifications.markedAllRead'));
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t('nav.notifications')}</h1>
        <button
          onClick={() => readAllMut.mutate()}
          className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          {t('notifications.markAllRead')}
        </button>
      </div>
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        {(data?.items || []).length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">{t('common.empty')}</div>
        ) : (
          data?.items.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex items-start justify-between gap-4 ${!n.readAt ? 'bg-brand-50/40 dark:bg-brand-600/10' : ''}`}
            >
              <div
                onClick={() => {
                  if (!n.readAt) readMut.mutate(n.id);
                  if (n.entityType === 'TASK' && n.entityId?.includes(':')) {
                    const [pid, tid] = n.entityId.split(':');
                    navigate(`/app/projects/${pid}?task=${tid}`);
                  } else if (n.entityType === 'CHAT' && n.entityId) {
                    navigate(`/app/chat?c=${n.entityId}`);
                  } else if (n.entityType === 'FRIENDSHIP' || n.entityType === 'INVITATION') {
                    navigate('/app/people');
                  }
                }}
                className="cursor-pointer flex-1"
              >
                <div className="font-semibold text-sm hover:text-brand-600 transition-colors">{n.title}</div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{n.body}</p>
                <div className="text-[11px] text-slate-400 mt-1">{formatLocaleDate(n.createdAt, locale)}</div>
              </div>
              {!n.readAt && (
                <button onClick={() => readMut.mutate(n.id)} className="text-xs text-brand-600 font-semibold shrink-0 hover:underline">
                  {t('notifications.markRead')}
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function ProfileSessionsPage() {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const isAr = locale === 'ar';
  const queryClient = useQueryClient();
  const { data: me } = useQuery<any>({ queryKey: ['me'], queryFn: () => api.get('/users/me') });
  const { data: sessions = [] } = useQuery<any[]>({ queryKey: ['sessions'], queryFn: () => api.get('/auth/sessions') });

  const [displayName, setDisplayName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [location, setLocation] = useState('');
  const [bio, setBio] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [initialized, setInitialized] = useState(false);

  if (me && !initialized) {
    setDisplayName(me.displayName || '');
    setJobTitle(me.profile?.jobTitle || '');
    setDepartment(me.profile?.department || '');
    setLocation(me.profile?.location || '');
    setBio(me.profile?.bio || '');
    setSkillsText((me.profile?.skills || []).join(', '));
    setInitialized(true);
  }

  const saveProfileMut = useMutation({
    mutationFn: () =>
      api.patch('/users/me/profile', {
        displayName,
        jobTitle,
        department,
        location,
        bio,
        skills: skillsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    onSuccess: () => {
      toast.success(isAr ? 'تم حفظ الملف الشخصي بنجاح' : 'Profile saved');
      queryClient.invalidateQueries({ queryKey: ['me'] });
      queryClient.invalidateQueries({ queryKey: ['people-directory'] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const revokeMut = useMutation({
    mutationFn: (id: string) => api.delete(`/auth/sessions/${id}`),
    onSuccess: () => {
      toast.info(t('profile.sessionRevoked'));
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
    },
  });

  return (
    <div className="space-y-6 max-w-3xl">
      <h1 className="text-2xl font-bold">{t('nav.profile')}</h1>
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 text-sm">
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-1">{t('profile.name')}</label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-1">{isAr ? 'المسمى الوظيفي' : 'Job Title'}</label>
            <input
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder={isAr ? 'مثال: مهندس برمجيات أول' : 'e.g. Senior Software Engineer'}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-1">{isAr ? 'القسم' : 'Department'}</label>
            <input
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder={isAr ? 'مثال: هندسة المنصات' : 'e.g. Engineering'}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-1">{isAr ? 'الموقع' : 'Location'}</label>
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder={isAr ? 'مثال: الرياض / عن بُعد' : 'e.g. Remote'}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-500 mb-1">{isAr ? 'النبذة التعريفية' : 'Bio'}</label>
          <textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder={isAr ? 'عرّف الفريق بخبرتك ومجالات عملك...' : 'Tell teammates about your expertise...'}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-500 mb-1">
            {isAr ? 'المهارات (مفصولة بفاصلة ,)' : 'Skills (comma separated)'}
          </label>
          <input
            value={skillsText}
            onChange={(e) => setSkillsText(e.target.value)}
            placeholder="React, NestJS, PostgreSQL, UI/UX"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent"
          />
        </div>
        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="text-xs text-slate-500">
            <span dir="ltr">{me?.email}</span> • {me?.emailVerified ? t('profile.yes') : t('profile.pending')}
          </div>
          <button
            onClick={() => saveProfileMut.mutate()}
            disabled={saveProfileMut.isPending}
            className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold"
          >
            {isAr ? 'حفظ الملف الشخصي' : 'Save Profile'}
          </button>
        </div>
      </div>

      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <h2 className="font-semibold">
          {t('profile.activeSessions')} ({sessions.length})
        </h2>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {sessions.map((s) => (
            <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <div dir="ltr" className="font-medium truncate max-w-md text-start">
                  {s.userAgent || (locale === 'ar' ? 'جلسة المتصفح' : 'Browser Session')}
                </div>
                <div className="text-slate-400">
                  {t('profile.created')}: {formatLocaleDate(s.createdAt, locale)}
                </div>
              </div>
              <button onClick={() => revokeMut.mutate(s.id)} className="text-red-600 font-semibold hover:underline shrink-0">
                {t('profile.revoke')}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-3">
      <h1 dir="ltr" className="text-5xl font-extrabold text-brand-600">
        404
      </h1>
      <p className="text-slate-500">{t('errors.notFound')}</p>
      <Link to="/app" className="px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-medium">
        {t('errors.backDashboard')}
      </Link>
    </div>
  );
}

export function ForbiddenPage() {
  const { t } = useTranslation();
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-3">
      <h1 dir="ltr" className="text-5xl font-extrabold text-red-600">
        403
      </h1>
      <p className="text-slate-500">{t('errors.forbidden')}</p>
      <Link to="/app" className="px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-medium">
        {t('errors.backDashboard')}
      </Link>
    </div>
  );
}
