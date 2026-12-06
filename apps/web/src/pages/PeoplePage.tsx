import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Briefcase,
  Check,
  FolderKanban,
  Mail,
  MapPin,
  MessageCircle,
  Search,
  Send,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatLocaleDate } from '../i18n';
import { useAppStore } from '../store/app.store';
import { toast } from '../components/ToastProvider';

function UserProfileModal({
  userId,
  workspaceId,
  onClose,
  onStartChat,
}: {
  userId: string;
  workspaceId: string | null;
  onClose: () => void;
  onStartChat: (targetUserId: string) => void;
}) {
  const { locale } = useAppStore();
  const isAr = locale === 'ar';
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery<any>({
    queryKey: ['user-rich-profile', userId],
    queryFn: () => api.get(`/users/${userId}/profile`),
  });

  const refreshSocial = () => {
    queryClient.invalidateQueries({ queryKey: ['user-rich-profile', userId] });
    queryClient.invalidateQueries({ queryKey: ['people-directory'] });
    queryClient.invalidateQueries({ queryKey: ['friends'] });
  };

  const friendReqMut = useMutation({
    mutationFn: () => api.post('/friends/request', { addresseeId: userId }),
    onSuccess: () => {
      toast.success(isAr ? 'تم إرسال طلب الصداقة' : 'Friend request sent');
      refreshSocial();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const acceptFriendMut = useMutation({
    mutationFn: (friendshipId: string) => api.post(`/friends/${friendshipId}/accept`, {}),
    onSuccess: () => {
      toast.success(isAr ? 'تمت الموافقة على الصداقة!' : 'Friend request accepted');
      refreshSocial();
    },
  });

  const inviteWsMut = useMutation({
    mutationFn: (email: string) => api.post(`/workspaces/${workspaceId}/invitations`, { email, role: 'MEMBER' }),
    onSuccess: () => {
      toast.success(isAr ? 'تم إرسال دعوة الانضمام لمساحة العمل' : 'Workspace invitation sent');
      queryClient.invalidateQueries({ queryKey: ['invitations'] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="tf-modal-pop bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[88vh] overflow-y-auto border border-slate-200 dark:border-slate-800"
      >
        {isLoading || !data ? (
          <div className="p-8 space-y-4">
            <div className="h-14 w-14 rounded-full bg-slate-200 dark:bg-slate-800 animate-pulse" />
            <div className="h-6 w-48 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
          </div>
        ) : (
          <>
            {/* Profile Header */}
            <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 bg-gradient-to-l from-brand-50/70 to-transparent dark:from-brand-950/30">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-16 h-16 rounded-2xl bg-brand-600 text-white flex items-center justify-center text-xl font-extrabold shrink-0 shadow-md">
                  {(data.user.displayName || 'U').slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h2 className="text-xl font-extrabold truncate">{data.user.displayName}</h2>
                  <div className="text-sm text-brand-600 dark:text-brand-400 font-semibold">
                    {data.user.profile?.jobTitle || (isAr ? 'عضو في المنصة' : 'Platform Member')}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
                    {data.user.profile?.department && (
                      <span className="inline-flex items-center gap-1">
                        <Briefcase className="w-3.5 h-3.5" /> {data.user.profile.department}
                      </span>
                    )}
                    {data.user.profile?.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" /> {data.user.profile.location}
                      </span>
                    )}
                    <span dir="ltr">{data.user.email}</span>
                  </div>
                </div>
              </div>
              <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Action Buttons */}
              <div className="flex flex-wrap gap-2">
                {data.friendshipStatus === 'NONE' || data.friendshipStatus === 'REJECTED' ? (
                  <button
                    onClick={() => friendReqMut.mutate()}
                    disabled={friendReqMut.isPending}
                    className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <UserPlus className="w-4 h-4" /> {isAr ? 'إرسال طلب صداقة' : 'Add Friend'}
                  </button>
                ) : data.friendshipStatus === 'PENDING_SENT' ? (
                  <span className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 text-xs font-bold">
                    {isAr ? 'تم إرسال طلب الصداقة (بانتظار الموافقة)' : 'Friend Request Pending'}
                  </span>
                ) : data.friendshipStatus === 'PENDING_RECEIVED' ? (
                  <button
                    onClick={() => acceptFriendMut.mutate(data.friendshipId)}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <Check className="w-4 h-4" /> {isAr ? 'قبول طلب الصداقة' : 'Accept Friend Request'}
                  </button>
                ) : data.friendshipStatus === 'ACCEPTED' ? (
                  <span className="px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4" /> {isAr ? 'أصدقاء' : 'Friends'}
                  </span>
                ) : null}

                {data.canChat && (
                  <button
                    onClick={() => onStartChat(data.user.id)}
                    className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:opacity-90 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-4 h-4" /> {isAr ? 'بدء محادثة (شات)' : 'Start Chat'}
                  </button>
                )}

                {workspaceId && !data.sharesWorkspace && (
                  <button
                    onClick={() => inviteWsMut.mutate(data.user.email)}
                    disabled={inviteWsMut.isPending}
                    className="px-4 py-2 rounded-xl border border-brand-500 text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-950/30 text-xs font-bold flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" /> {isAr ? 'دعوة لمساحة العمل' : 'Invite to Workspace'}
                  </button>
                )}
              </div>

              {/* Bio & Skills */}
              {data.user.profile?.bio && (
                <div className="space-y-1">
                  <h3 className="text-xs font-bold text-slate-400">{isAr ? 'نبذة تعريفية' : 'About'}</h3>
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{data.user.profile.bio}</p>
                </div>
              )}

              {data.user.profile?.skills?.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-slate-400">{isAr ? 'المهارات والتخصصات' : 'Skills'}</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {data.user.profile.skills.map((sk: string) => (
                      <span
                        key={sk}
                        className="px-2.5 py-1 rounded-lg bg-brand-50 dark:bg-brand-600/20 text-brand-700 dark:text-brand-300 text-xs font-semibold"
                      >
                        {sk}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Stats */}
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-center">
                  <div dir="ltr" className="text-xl font-extrabold text-brand-600">
                    {data.stats.totalProjects}
                  </div>
                  <div className="text-xs text-slate-500">{isAr ? 'المشاريع' : 'Projects'}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-center">
                  <div dir="ltr" className="text-xl font-extrabold text-emerald-600">
                    {data.stats.completedTasks}
                  </div>
                  <div className="text-xs text-slate-500">{isAr ? 'مهام منجزة' : 'Completed Tasks'}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-center">
                  <div dir="ltr" className="text-xl font-extrabold text-slate-700 dark:text-slate-200">
                    {data.stats.sharedWorkspaces}
                  </div>
                  <div className="text-xs text-slate-500">{isAr ? 'مساحات مشتركة' : 'Shared Workspaces'}</div>
                </div>
              </div>

              {/* Visible Projects */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold flex items-center gap-1.5">
                  <FolderKanban className="w-4 h-4 text-brand-600" /> {isAr ? 'المشاريع التي تمت دعوتك إليها معه' : 'Invited Shared Projects'}
                </h3>
                {data.projects.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    {isAr
                      ? 'لا تظهر إلا المشاريع التي قام بدعوتك إليها أو دعوته إليها — لا توجد مشاريع مشتركة بعد.'
                      : 'No shared visible projects yet.'}
                  </p>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    {data.projects.map((p: any) => (
                      <div key={p.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-sm truncate">{p.name}</span>
                          <span dir="ltr" className="text-xs font-mono text-brand-600">
                            {p.key}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">{p.workspace?.name}</div>
                        <div className="text-[11px] text-slate-400">
                          {p._count?.tasks ?? 0} {isAr ? 'مهام' : 'tasks'} • {p._count?.members ?? 0} {isAr ? 'أعضاء' : 'members'}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function PeoplePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeWorkspaceId: workspaceId, locale } = useAppStore();
  const isAr = locale === 'ar';

  const [tab, setTab] = useState<'directory' | 'friends' | 'requests' | 'invitations'>('directory');
  const [q, setQ] = useState('');
  const [skill, setSkill] = useState('');
  const [department, setDepartment] = useState('');
  const [onlyWorkspace, setOnlyWorkspace] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  const queryParams = new URLSearchParams();
  if (q.trim()) queryParams.set('q', q.trim());
  if (skill.trim()) queryParams.set('skill', skill.trim());
  if (department.trim()) queryParams.set('department', department.trim());
  if (onlyWorkspace && workspaceId) queryParams.set('workspaceId', workspaceId);

  const { data: people = [], isLoading } = useQuery<any[]>({
    queryKey: ['people-directory', q, skill, department, onlyWorkspace, workspaceId],
    queryFn: () => api.get(`/users/directory?${queryParams.toString()}`),
  });

  const { data: friendsData } = useQuery<any>({
    queryKey: ['friends'],
    queryFn: () => api.get('/friends'),
  });

  const { data: myInvitations = [] } = useQuery<any[]>({
    queryKey: ['my-invitations'],
    queryFn: () => api.get('/invitations/me'),
  });

  const startChatMut = useMutation({
    mutationFn: (targetUserId: string) => api.post<any>('/chat/conversations', { targetUserId }),
    onSuccess: (conv) => {
      setSelectedUserId(null);
      navigate(`/app/chat?c=${conv.id}`);
    },
    onError: (err: any) => toast.error(err.message),
  });

  const acceptInviteMut = useMutation({
    mutationFn: (id: string) => api.post<any>(`/invitations/id/${id}/accept`, {}),
    onSuccess: (res) => {
      toast.success(isAr ? `تم الانضمام إلى "${res.workspaceName}" بنجاح!` : `Joined ${res.workspaceName}!`);
      queryClient.invalidateQueries({ queryKey: ['my-invitations'] });
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      queryClient.invalidateQueries({ queryKey: ['people-directory'] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const rejectInviteMut = useMutation({
    mutationFn: (id: string) => api.post(`/invitations/id/${id}/reject`, {}),
    onSuccess: () => {
      toast.info(isAr ? 'تم رفض الدعوة' : 'Invitation rejected');
      queryClient.invalidateQueries({ queryKey: ['my-invitations'] });
    },
  });

  const acceptFriendMut = useMutation({
    mutationFn: (id: string) => api.post(`/friends/${id}/accept`, {}),
    onSuccess: () => {
      toast.success(isAr ? 'تمت الموافقة على الصداقة! يمكنك بدء المحادثة الآن.' : 'Friend request accepted!');
      queryClient.invalidateQueries({ queryKey: ['friends'] });
      queryClient.invalidateQueries({ queryKey: ['people-directory'] });
    },
  });

  const rejectFriendMut = useMutation({
    mutationFn: (id: string) => api.post(`/friends/${id}/reject`, {}),
    onSuccess: () => {
      toast.info(isAr ? 'تم رفض الطلب' : 'Request rejected');
      queryClient.invalidateQueries({ queryKey: ['friends'] });
      queryClient.invalidateQueries({ queryKey: ['people-directory'] });
    },
  });

  const incomingCount = friendsData?.incomingRequests?.length || 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{isAr ? 'الأشخاص والدعوات والصداقات' : 'People, Invitations & Friends'}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isAr
              ? 'ابحث عن الأشخاص حسب المهارة أو القسم، تصفّح ملفاتهم ومشاريعهم، أرسل طلبات الصداقة أو الدعوات، وابدأ المحادثة.'
              : 'Search people by skill or department, inspect profiles & projects, manage friend requests and workspace invitations.'}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'directory', label: isAr ? 'دليل الأشخاص' : 'Directory', icon: Users, count: people.length },
          { id: 'friends', label: isAr ? 'الأصدقاء' : 'Friends', icon: UserCheck, count: friendsData?.friends?.length || 0 },
          { id: 'requests', label: isAr ? 'طلبات الصداقة' : 'Friend Requests', icon: UserPlus, count: incomingCount, highlight: incomingCount > 0 },
          { id: 'invitations', label: isAr ? 'دعوات مساحات العمل' : 'Workspace Invites', icon: Mail, count: myInvitations.length, highlight: myInvitations.length > 0 },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id as any)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${
                active
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-brand-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
              <span
                dir="ltr"
                className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                  active ? 'bg-white/20 text-white' : item.highlight ? 'bg-red-600 text-white' : 'bg-slate-100 dark:bg-slate-800'
                }`}
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: ADVANCED PEOPLE DIRECTORY */}
      {tab === 'directory' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={isAr ? 'بحث بالاسم، البريد، أو المسمى...' : 'Search name, email, title...'}
                className="w-full ps-9 pe-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent"
              />
            </div>
            <input
              value={skill}
              onChange={(e) => setSkill(e.target.value)}
              placeholder={isAr ? 'تصفية حسب المهارة (مثل NestJS)...' : 'Filter by skill (e.g. React)...'}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent"
            />
            <input
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder={isAr ? 'تصفية حسب القسم...' : 'Filter by department...'}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent"
            />
            <label className="flex items-center gap-2 text-xs font-semibold px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer">
              <input type="checkbox" checked={onlyWorkspace} onChange={(e) => setOnlyWorkspace(e.target.checked)} />
              {isAr ? 'أعضاء مساحة العمل الحالية فقط' : 'Current workspace only'}
            </label>
          </div>

          {isLoading ? (
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-44 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
              ))}
            </div>
          ) : people.length === 0 ? (
            <div className="p-10 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-slate-500 text-sm">
              {isAr ? 'لا يوجد أشخاص يطابقون معايير البحث الحالية.' : 'No people match your filters.'}
            </div>
          ) : (
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
              {people.map((person) => (
                <div
                  key={person.id}
                  className="tf-card-hover p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <button
                        onClick={() => setSelectedUserId(person.id)}
                        className="flex items-center gap-3 text-start min-w-0 group"
                      >
                        <div className="w-11 h-11 rounded-xl bg-brand-100 dark:bg-brand-600/30 text-brand-700 dark:text-brand-300 flex items-center justify-center font-extrabold text-sm shrink-0">
                          {(person.displayName || 'U').slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-sm group-hover:text-brand-600 transition-colors truncate">
                            {person.displayName}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {person.profile?.jobTitle || (isAr ? 'عضو' : 'Member')}
                          </div>
                        </div>
                      </button>
                      {person.friendshipStatus === 'ACCEPTED' && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold shrink-0">
                          {isAr ? 'صديق' : 'Friend'}
                        </span>
                      )}
                    </div>

                    {person.profile?.skills?.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {person.profile.skills.slice(0, 4).map((sk: string) => (
                          <span
                            key={sk}
                            className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-medium"
                          >
                            {sk}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      onClick={() => setSelectedUserId(person.id)}
                      className="flex-1 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-brand-500 text-xs font-bold transition-colors"
                    >
                      {isAr ? 'عرض الملف والمشاريع' : 'View Profile'}
                    </button>
                    {person.canChat && (
                      <button
                        onClick={() => startChatMut.mutate(person.id)}
                        className="px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold inline-flex items-center gap-1"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> {isAr ? 'شات' : 'Chat'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FRIENDS */}
      {tab === 'friends' && (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {(friendsData?.friends || []).length === 0 ? (
            <div className="md:col-span-2 xl:col-span-3 p-10 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-slate-500 text-sm">
              {isAr ? 'لا يوجد أصدقاء بعد. ابحث في دليل الأشخاص وأرسل طلب صداقة!' : 'No friends yet.'}
            </div>
          ) : (
            friendsData.friends.map((f: any) => (
              <div
                key={f.friendshipId}
                className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
              >
                <button onClick={() => setSelectedUserId(f.user.id)} className="text-start min-w-0">
                  <div className="font-bold text-sm truncate hover:text-brand-600">{f.user.displayName}</div>
                  <div className="text-xs text-slate-500 truncate">{f.user.profile?.jobTitle || f.user.email}</div>
                </button>
                <button
                  onClick={() => startChatMut.mutate(f.user.id)}
                  className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> {isAr ? 'مراسلة' : 'Chat'}
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: FRIEND REQUESTS */}
      {tab === 'requests' && (
        <div className="space-y-4 max-w-3xl">
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="font-bold text-sm">{isAr ? 'طلبات الصداقة الواردة' : 'Incoming Friend Requests'}</h2>
            {(friendsData?.incomingRequests || []).length === 0 ? (
              <p className="text-xs text-slate-400">{isAr ? 'لا توجد طلبات واردة حالياً.' : 'No incoming requests.'}</p>
            ) : (
              friendsData.incomingRequests.map((req: any) => (
                <div key={req.friendshipId} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-3">
                  <button onClick={() => setSelectedUserId(req.user.id)} className="text-start min-w-0">
                    <div className="font-bold text-sm hover:text-brand-600">{req.user.displayName}</div>
                    <div className="text-xs text-slate-500">{req.user.profile?.jobTitle || req.user.email}</div>
                  </button>
                  <div className="flex gap-2 shrink-0">
                    <button
                      onClick={() => acceptFriendMut.mutate(req.friendshipId)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                    >
                      {isAr ? 'قبول' : 'Accept'}
                    </button>
                    <button
                      onClick={() => rejectFriendMut.mutate(req.friendshipId)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold"
                    >
                      {isAr ? 'رفض' : 'Reject'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: IN-APP WORKSPACE INVITATIONS (1-CLICK ACCEPT) */}
      {tab === 'invitations' && (
        <div className="space-y-3 max-w-3xl">
          {myInvitations.length === 0 ? (
            <div className="p-10 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-slate-500 text-sm">
              {isAr ? 'لا توجد دعوات مساحات عمل معلّقة حالياً.' : 'No pending workspace invitations.'}
            </div>
          ) : (
            myInvitations.map((inv) => (
              <div
                key={inv.id}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-brand-200 dark:border-brand-900 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="font-extrabold text-base">{inv.workspace?.name}</div>
                  <div className="text-xs text-slate-500">
                    {isAr ? `دعوة من ${inv.invitedBy?.displayName}` : `Invited by ${inv.invitedBy?.displayName}`} •{' '}
                    {formatLocaleDate(inv.createdAt, locale)}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => acceptInviteMut.mutate(inv.id)}
                    disabled={acceptInviteMut.isPending}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                  >
                    {isAr ? 'قبول الدعوة والانضمام' : 'Accept & Join'}
                  </button>
                  <button
                    onClick={() => rejectInviteMut.mutate(inv.id)}
                    className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold"
                  >
                    {isAr ? 'رفض' : 'Reject'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {selectedUserId && (
        <UserProfileModal
          userId={selectedUserId}
          workspaceId={workspaceId}
          onClose={() => setSelectedUserId(null)}
          onStartChat={(uid) => startChatMut.mutate(uid)}
        />
      )}
    </div>
  );
}
