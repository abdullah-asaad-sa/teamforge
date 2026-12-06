import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, MessageCircle, Send } from 'lucide-react';
import { api } from '../lib/api';
import { useAppStore } from '../store/app.store';
import { toast } from '../components/ToastProvider';

export function ChatPage() {
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { user, locale } = useAppStore();
  const isAr = locale === 'ar';

  const [activeConvId, setActiveConvId] = useState<string | null>(params.get('c'));
  const [text, setText] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const { data: convData } = useQuery<{ items: any[]; totalUnread: number }>({
    queryKey: ['chat-conversations'],
    queryFn: () => api.get('/chat/conversations'),
    refetchInterval: 8000,
  });

  const conversations = convData?.items || [];

  useEffect(() => {
    if (!activeConvId && conversations.length > 0) {
      setActiveConvId(conversations[0].id);
    }
  }, [activeConvId, conversations]);

  const { data: messages = [] } = useQuery<any[]>({
    queryKey: ['chat-messages', activeConvId],
    queryFn: () => api.get(`/chat/conversations/${activeConvId}/messages`),
    enabled: Boolean(activeConvId),
    refetchInterval: 4000,
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeConvId]);

  const sendMut = useMutation({
    mutationFn: () => api.post(`/chat/conversations/${activeConvId}/messages`, { content: text.trim() }),
    onSuccess: () => {
      setText('');
      queryClient.invalidateQueries({ queryKey: ['chat-messages', activeConvId] });
      queryClient.invalidateQueries({ queryKey: ['chat-conversations'] });
    },
    onError: (err: any) => toast.error(err.message || 'Failed to send'),
  });

  const activeConv = conversations.find((c) => c.id === activeConvId);

  return (
    <div className="h-[calc(100vh-7.5rem)] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden grid md:grid-cols-12 shadow-sm">
      {/* Conversations List */}
      <div className="md:col-span-4 border-e border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 font-bold text-base flex items-center justify-between">
          <span>{isAr ? 'المحادثات المباشرة' : 'Direct Messages'}</span>
          {(convData?.totalUnread || 0) > 0 && (
            <span dir="ltr" className="px-2 py-0.5 rounded-full bg-brand-600 text-white text-xs font-bold">
              {convData?.totalUnread}
            </span>
          )}
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {conversations.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400 space-y-2">
              <MessageCircle className="w-8 h-8 mx-auto text-slate-300" />
              <p>
                {isAr
                  ? 'لا توجد محادثات بعد. افتح صفحة «الأشخاص والدعوات» لبدء محادثة مع أصدقائك أو زملائك في مساحة العمل.'
                  : 'No conversations yet. Visit People to start chatting with friends or teammates.'}
              </p>
            </div>
          ) : (
            conversations.map((c) => {
              const selected = c.id === activeConvId;
              return (
                <button
                  key={c.id}
                  onClick={() => {
                    setActiveConvId(c.id);
                    setParams({ c: c.id });
                  }}
                  className={`w-full p-3.5 text-start flex items-center justify-between gap-3 transition-colors ${
                    selected ? 'bg-brand-50 dark:bg-brand-600/20' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-brand-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                      {(c.otherUser?.displayName || 'U').slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-sm truncate">{c.otherUser?.displayName}</div>
                      <div className="text-xs text-slate-500 truncate">
                        {c.lastMessage?.content || (isAr ? 'ابدأ المحادثة...' : 'Start chatting...')}
                      </div>
                    </div>
                  </div>
                  {c.unreadCount > 0 && (
                    <span dir="ltr" className="px-2 py-0.5 rounded-full bg-brand-600 text-white text-[10px] font-bold shrink-0">
                      {c.unreadCount}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Active Chat Thread */}
      <div className="md:col-span-8 flex flex-col overflow-hidden bg-slate-50/40 dark:bg-slate-950/30">
        {!activeConv ? (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-400 gap-2 p-6 text-center">
            <MessageCircle className="w-10 h-10 opacity-40" />
            <p className="text-sm">{isAr ? 'اختر محادثة من القائمة للبدء' : 'Select a conversation to start chatting'}</p>
          </div>
        ) : (
          <>
            <div className="px-5 py-3.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3 shrink-0">
              <div className="w-9 h-9 rounded-xl bg-brand-600 text-white flex items-center justify-center font-bold text-xs">
                {(activeConv.otherUser?.displayName || 'U').slice(0, 2).toUpperCase()}
              </div>
              <div>
                <div className="font-bold text-sm">{activeConv.otherUser?.displayName}</div>
                <div className="text-xs text-slate-500">{activeConv.otherUser?.profile?.jobTitle || activeConv.otherUser?.email}</div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.map((m) => {
                const mine = m.senderId === user?.id;
                return (
                  <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[78%] px-4 py-2.5 rounded-2xl text-sm shadow-sm space-y-1 ${
                        mine
                          ? 'bg-brand-600 text-white rounded-ee-sm'
                          : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-es-sm'
                      }`}
                    >
                      <div className="leading-relaxed whitespace-pre-wrap">{m.content}</div>
                      <div className={`text-[10px] flex items-center justify-end gap-1 ${mine ? 'text-white/75' : 'text-slate-400'}`}>
                        <span>
                          {new Date(m.createdAt).toLocaleTimeString(isAr ? 'ar-SA-u-nu-latn' : 'en-US', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {mine && <CheckCheck className={`w-3 h-3 ${m.readAt ? 'text-emerald-300' : 'opacity-60'}`} />}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            <div className="p-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex gap-2 shrink-0">
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && text.trim() && !sendMut.isPending) sendMut.mutate();
                }}
                placeholder={isAr ? 'اكتب رسالتك هنا واضغط Enter...' : 'Type your message and press Enter...'}
                className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900"
              />
              <button
                disabled={!text.trim() || sendMut.isPending}
                onClick={() => sendMut.mutate()}
                className="px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-40 transition-colors"
              >
                <Send className="w-4 h-4 rtl:rotate-180" /> {isAr ? 'إرسال' : 'Send'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
