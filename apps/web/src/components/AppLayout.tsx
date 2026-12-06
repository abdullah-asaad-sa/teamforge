import React, { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  FolderKanban,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  User,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useRealtimeSync } from '../lib/realtime';
import { useAppStore } from '../store/app.store';
import { toast } from './ToastProvider';

export function AppLayout() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const projectId = useMatch('/app/projects/:projectId')?.params.projectId;
  const queryClient = useQueryClient();
  const { user, activeWorkspaceId, setActiveWorkspaceId, locale, setLocale, theme, setTheme, clearAuth } =
    useAppStore();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [showCreateWs, setShowCreateWs] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [newWsName, setNewWsName] = useState('');

  const { data: workspaces = [] } = useQuery<any[]>({
    queryKey: ['workspaces'],
    queryFn: () => api.get('/workspaces'),
  });

  useEffect(() => {
    if (!activeWorkspaceId && workspaces.length > 0) {
      setActiveWorkspaceId(workspaces[0].id);
    }
  }, [activeWorkspaceId, workspaces, setActiveWorkspaceId]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowCreateWs(false);
        setShowLogoutConfirm(false);
        setMobileMenuOpen(false);
        setSearchQuery('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const { data: projects = [] } = useQuery<any[]>({
    queryKey: ['projects', activeWorkspaceId],
    queryFn: () => api.get(`/workspaces/${activeWorkspaceId}/projects`),
    enabled: Boolean(activeWorkspaceId),
  });

  const { data: chatData } = useQuery<{ items: any[]; totalUnread: number }>({
    queryKey: ['chat-conversations'],
    queryFn: () => api.get('/chat/conversations'),
    refetchInterval: 15000,
  });

  const { data: pendingInvites = [] } = useQuery<any[]>({
    queryKey: ['my-invitations'],
    queryFn: () => api.get('/invitations/me'),
    refetchInterval: 30000,
  });

  const { data: friendsSummary } = useQuery<any>({
    queryKey: ['friends'],
    queryFn: () => api.get('/friends'),
    refetchInterval: 30000,
  });

  const { data: notifData } = useQuery<{ items: any[]; unreadCount: number }>({
    queryKey: ['notifications'],
    queryFn: () => api.get('/notifications'),
    refetchInterval: 30000,
  });

  const { data: searchResults } = useQuery<any>({
    queryKey: ['search', activeWorkspaceId, debouncedSearch],
    queryFn: ({ signal }) => api.get(`/search?workspaceId=${activeWorkspaceId}&q=${encodeURIComponent(debouncedSearch)}`, signal),
    enabled: Boolean(activeWorkspaceId && debouncedSearch.length >= 2 && debouncedSearch.length <= 120),
  });

  useRealtimeSync(activeWorkspaceId, projectId);

  const createWorkspaceMut = useMutation({
    mutationFn: (name: string) => api.post<any>('/workspaces', { name }),
    onSuccess: (ws) => {
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      setActiveWorkspaceId(ws.id);
      if (projectId) navigate('/app/projects');
      setNewWsName('');
      setShowCreateWs(false);
      toast.success(ws.name);
    },
    onError: (err: any) => toast.error(err.message || 'Error'),
  });

  const handleLogout = async () => {
    await api.post('/auth/logout').catch(() => undefined);
    clearAuth();
    queryClient.clear();
    navigate('/login');
  };

  const navItems = [
    { to: '/app', label: t('nav.dashboard'), icon: LayoutDashboard, exact: true },
    { to: '/app/projects', label: t('nav.projects'), icon: FolderKanban },
    {
      to: '/app/people',
      label: locale === 'ar' ? 'الأشخاص والدعوات' : 'People & Invites',
      icon: Users,
      badge: (pendingInvites?.length || 0) + (friendsSummary?.incomingRequests?.length || 0),
    },
    {
      to: '/app/chat',
      label: locale === 'ar' ? 'المحادثات' : 'Messages',
      icon: MessageCircle,
      badge: chatData?.totalUnread || 0,
    },
    { to: '/app/reports', label: t('nav.reports'), icon: BarChart3 },
    { to: '/app/notifications', label: t('nav.notifications'), icon: Bell, badge: notifData?.unreadCount || 0 },
    { to: '/app/settings', label: t('nav.settings'), icon: Settings },
    { to: '/app/profile', label: t('nav.profile'), icon: User },
  ];

  const isNestedPage = location.pathname !== '/app' && location.pathname !== '/app/';

  const currentPageTitle = (() => {
    if (location.pathname.startsWith('/app/projects/')) {
      const pid = location.pathname.split('/app/projects/')[1]?.split('/')[0];
      const found = projects.find((p) => p.id === pid);
      return found ? found.name : t('nav.projects');
    }
    const matched = navItems.find((item) => (item.exact ? location.pathname === item.to : location.pathname.startsWith(item.to)));
    return matched?.label || t('nav.dashboard');
  })();

  const SidebarContent = (
    <div className="h-full flex flex-col bg-white dark:bg-slate-900">
      <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <Link to="/app" onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-2.5 font-bold text-lg text-brand-600 dark:text-brand-400">
          <div className="w-8 h-8 rounded-lg bg-brand-600 text-white flex items-center justify-center text-xs font-extrabold shrink-0 shadow-sm">
            ت ف
          </div>
          <span className="truncate">{t('appName')}</span>
        </Link>
        <button
          className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close sidebar"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Workspace Switcher */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-1.5 shrink-0">
        <label className="text-[11px] font-semibold text-slate-500">{t('workspace.switch')}</label>
        <div className="flex gap-1.5">
          <select
            aria-label={t('workspace.switch')}
            value={activeWorkspaceId || ''}
            onChange={(e) => {
              setActiveWorkspaceId(e.target.value);
              if (projectId) navigate('/app/projects');
              queryClient.invalidateQueries({ queryKey: ['projects'] });
              queryClient.invalidateQueries({ queryKey: ['analytics'] });
              queryClient.invalidateQueries({ queryKey: ['activity'] });
            }}
            className="flex-1 min-w-0 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 truncate font-medium"
          >
            {workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name}
              </option>
            ))}
          </select>
          <button
            onClick={() => setShowCreateWs(true)}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-brand-50 hover:border-brand-300 hover:text-brand-600 dark:hover:bg-slate-800 shrink-0 transition-colors"
            title={t('workspace.create')}
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Navigation */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = item.exact
            ? location.pathname === item.to || location.pathname === `${item.to}/`
            : location.pathname.startsWith(item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                active
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge ? (
                <span
                  dir="ltr"
                  className={`px-2 py-0.5 text-xs rounded-full font-bold shrink-0 ${
                    active ? 'bg-white/20 text-white' : 'bg-brand-600 text-white'
                  }`}
                >
                  {item.badge}
                </span>
              ) : null}
            </Link>
          );
        })}

        {/* Quick Projects List */}
        {projects.length > 0 && (
          <div className="pt-4 mt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="px-3 pb-2 text-[11px] font-bold text-slate-400 flex items-center justify-between">
              <span>{t('nav.projects')}</span>
              <Link to="/app/projects" onClick={() => setMobileMenuOpen(false)} className="text-brand-600 hover:underline">
                +
              </Link>
            </div>
            <div className="space-y-1">
              {projects.slice(0, 8).map((p) => {
                const isProjActive = location.pathname.includes(p.id);
                return (
                  <Link
                    key={p.id}
                    to={`/app/projects/${p.id}`}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                      isProjActive
                        ? 'bg-brand-50 dark:bg-brand-600/20 font-semibold text-brand-700 dark:text-brand-300'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="truncate">{p.name}</span>
                    <span dir="ltr" className="text-[11px] font-mono text-slate-400 shrink-0">
                      {p.key}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      {/* User Footer */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <Link
          to="/app/profile"
          onClick={() => setMobileMenuOpen(false)}
          className="flex items-center gap-2.5 min-w-0 hover:opacity-80 transition-opacity"
        >
          <div className="w-8 h-8 rounded-full bg-brand-100 dark:bg-brand-600/30 text-brand-700 dark:text-brand-300 flex items-center justify-center text-xs font-bold shrink-0">
            {(user?.displayName || 'U').slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">{user?.displayName}</div>
            <div dir="ltr" className="text-[11px] text-slate-500 truncate text-start">
              {user?.email}
            </div>
          </div>
        </Link>
        <button
          onClick={() => setShowLogoutConfirm(true)}
          className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0 transition-colors"
          title={t('nav.logout')}
        >
          <LogOut className="w-4 h-4 rtl:rotate-180" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Static Sidebar — Always visible on lg+ in BOTH RTL and LTR (zero transform conflicts!) */}
      <aside className="hidden lg:block w-64 shrink-0 border-e border-slate-200 dark:border-slate-800 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/45" onClick={() => setMobileMenuOpen(false)} aria-hidden="true" />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full border-e border-slate-200 dark:border-slate-800 shadow-2xl">
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 sticky top-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            {isNestedPage && (
              <button
                onClick={() => navigate(-1)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 transition-colors"
                title={locale === 'ar' ? 'رجوع' : 'Back'}
              >
                <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
                <span className="hidden sm:inline">{locale === 'ar' ? 'رجوع' : 'Back'}</span>
              </button>
            )}

            <div className="hidden md:flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200 truncate">
              <span className="truncate">{currentPageTitle}</span>
            </div>
          </div>

          {/* Search Input */}
          <div className="flex-1 max-w-md relative">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('nav.searchPlaceholder')}
              className="w-full ps-9 pe-3 py-1.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 transition-colors"
            />
            {searchQuery.trim().length >= 2 && searchResults && (
              <div className="absolute start-0 end-0 top-11 z-50 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-3 space-y-1.5 max-h-80 overflow-y-auto">
                {searchResults.tasks?.length === 0 && searchResults.projects?.length === 0 ? (
                  <div className="text-xs text-slate-500 py-2 text-center">{t('common.empty')}</div>
                ) : (
                  <>
                    {searchResults.projects?.map((p: any) => (
                      <button
                        key={p.id}
                        onClick={() => {
                          setSearchQuery('');
                          navigate(`/app/projects/${p.id}`);
                        }}
                        className="w-full text-start px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-sm flex items-center justify-between gap-2"
                      >
                        <span className="truncate">{p.name}</span>
                        <span dir="ltr" className="text-xs font-mono text-brand-600 shrink-0">
                          {p.key}
                        </span>
                      </button>
                    ))}
                    {searchResults.tasks?.map((tk: any) => (
                      <button
                        key={tk.id}
                        onClick={() => {
                          setSearchQuery('');
                          navigate(`/app/projects/${tk.projectId}?task=${tk.id}`);
                        }}
                        className="w-full text-start px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-sm flex items-center justify-between gap-2"
                      >
                        <span className="truncate">{tk.title}</span>
                        <span dir="ltr" className="text-xs font-mono text-slate-400 shrink-0">
                          {tk.key}
                        </span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/app/notifications"
              className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title={t('nav.notifications')}
            >
              <Bell className="w-4 h-4" />
              {(notifData?.unreadCount || 0) > 0 && (
                <span className="absolute -top-1 -end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {notifData?.unreadCount}
                </span>
              )}
            </Link>
            <button
              onClick={() => setLocale(locale === 'en' ? 'ar' : 'en')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Globe className="w-3.5 h-3.5" />
              {locale === 'en' ? 'العربية' : 'EN'}
            </button>
            <button
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 overflow-x-hidden max-w-[1600px] w-full mx-auto">
          <div key={location.pathname} className="tf-fade-up">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Create Workspace Modal */}
      {showCreateWs && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setShowCreateWs(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="tf-modal-pop bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4 border border-slate-200 dark:border-slate-800"
          >
            <h2 className="text-lg font-bold">{t('workspace.create')}</h2>
            <input
              type="text"
              autoFocus
              value={newWsName}
              onChange={(e) => setNewWsName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newWsName.trim()) createWorkspaceMut.mutate(newWsName.trim());
              }}
              placeholder={t('workspace.createPlaceholder')}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowCreateWs(false)}
                className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700"
              >
                {t('common.cancel')}
              </button>
              <button
                disabled={!newWsName.trim() || createWorkspaceMut.isPending}
                onClick={() => createWorkspaceMut.mutate(newWsName.trim())}
                className="px-4 py-1.5 text-sm rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-medium disabled:opacity-50"
              >
                {t('common.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Logout Confirmation Modal */}
      {showLogoutConfirm && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setShowLogoutConfirm(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="tf-modal-pop bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-4 border border-slate-200 dark:border-slate-800"
          >
            <h2 className="text-base font-bold">{locale === 'ar' ? 'تأكيد تسجيل الخروج' : 'Confirm Sign Out'}</h2>
            <p className="text-sm text-slate-500">
              {locale === 'ar'
                ? 'هل تريد تسجيل الخروج من حسابك الحالي؟ ستبقى جميع بياناتك ومشاريعك محفوظة بأمان.'
                : 'Are you sure you want to sign out? All your data remains safely saved.'}
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowLogoutConfirm(false)}
                className="px-3.5 py-2 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700"
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={handleLogout}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-red-600 hover:bg-red-700 text-white"
              >
                {t('nav.logout')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
