import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastContainer } from './components/ToastProvider';
import { LandingPage } from './pages/LandingPage';
import {
  AcceptInvitationPage,
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from './pages/AuthPages';
import {
  ForbiddenPage,
  NotFoundPage,
  NotificationsPage,
  ProfileSessionsPage,
  WorkspaceSettingsPage,
} from './pages/SettingsAndProfilePages';
import { useAppStore } from './store/app.store';
import { useTranslation } from 'react-i18next';
import { ApiError } from './lib/api';

const AppLayout = lazy(() => import('./components/AppLayout').then((module) => ({ default: module.AppLayout })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((module) => ({ default: module.DashboardPage })));
const ProjectsPage = lazy(() => import('./pages/ProjectsPage').then((module) => ({ default: module.ProjectsPage })));
const ProjectWorkspacePage = lazy(() => import('./pages/ProjectWorkspacePage').then((module) => ({ default: module.ProjectWorkspacePage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((module) => ({ default: module.ReportsPage })));
const PeoplePage = lazy(() => import('./pages/PeoplePage').then((module) => ({ default: module.PeoplePage })));
const ChatPage = lazy(() => import('./pages/ChatPage').then((module) => ({ default: module.ChatPage })));

const queryClient = new QueryClient({
  defaultOptions: { queries: {
    retry: (failureCount, error) => failureCount < 1 && (!(error instanceof ApiError) || error.statusCode >= 500),
    staleTime: 10000,
  } },
});

useAppStore.subscribe((state, previous) => {
  if (state.user?.id !== previous.user?.id) queryClient.clear();
});

function RequireAuth({ children }: { children: React.ReactNode }) {
  const token = useAppStore((s) => s.accessToken);
  if (!token) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export function App() {
  const { t } = useTranslation();
  return (
    <ErrorBoundary variant="page">
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Suspense fallback={<p role="status" className="p-6 text-center">{t('common.loading')}</p>}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/invitations/accept" element={<AcceptInvitationPage />} />
            <Route path="/403" element={<ForbiddenPage />} />

            <Route
              path="/app"
              element={
                <RequireAuth>
                  <AppLayout />
                </RequireAuth>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="projects" element={<ProjectsPage />} />
              <Route path="projects/:projectId" element={<ProjectWorkspacePage />} />
              <Route path="people" element={<PeoplePage />} />
              <Route path="chat" element={<ChatPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="settings" element={<WorkspaceSettingsPage />} />
              <Route path="profile" element={<ProfileSessionsPage />} />
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
          </Suspense>
          <ToastContainer />
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
