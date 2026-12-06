import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { useAppStore } from '../store/app.store';
import { refreshTokens } from './api';

export function useRealtimeSync(workspaceId: string | null, projectId?: string) {
  const accessToken = useAppStore((state) => state.accessToken);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!accessToken) return;

    const socket = io('/realtime', { auth: { token: accessToken }, autoConnect: false });
    const invalidateNotifications = () => queryClient.invalidateQueries({ queryKey: ['notifications'] });
    const invalidateWorkspace = () => {
      if (!workspaceId) return;
      for (const key of ['analytics', 'activity', 'projects']) {
        queryClient.invalidateQueries({ queryKey: [key, workspaceId] });
      }
      invalidateNotifications();
    };
    const invalidateProject = () => {
      if (!projectId) return;
      for (const key of ['board', 'tasks', 'timeline', 'calendar']) {
        queryClient.invalidateQueries({ queryKey: [key, projectId] });
      }
      for (const key of ['task', 'task-activity', 'comments', 'attachments']) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    };
    const invalidateMessages = () => {
      queryClient.invalidateQueries({ queryKey: ['chat-conversations'] });
      queryClient.invalidateQueries({ queryKey: ['chat-messages'] });
      invalidateNotifications();
    };

    let previouslyConnected = false;
    socket.on('connect', () => {
      if (workspaceId) socket.emit('room:join', { roomType: 'workspace', id: workspaceId });
      if (projectId) socket.emit('room:join', { roomType: 'project', id: projectId });
      if (previouslyConnected) {
        invalidateWorkspace();
        invalidateProject();
        invalidateMessages();
      }
      previouslyConnected = true;
    });
    socket.on('workspace.changed', invalidateWorkspace);
    socket.on('project.changed', invalidateProject);
    socket.on('chat.message', invalidateMessages);
    socket.on('notification.created', invalidateNotifications);
    socket.on('disconnect', (reason) => {
      if (reason === 'io server disconnect' && useAppStore.getState().accessToken === accessToken) {
        void refreshTokens().catch(() => undefined);
      }
    });
    socket.connect();

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [accessToken, workspaceId, projectId, queryClient]);
}
