import React, { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import { api } from '../lib/api';
import { useAppStore } from '../store/app.store';
import { toast } from '../components/ToastProvider';

function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
      <div className="tf-modal-pop w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-lg p-6 sm:p-7 space-y-5">
        <div className="text-center space-y-1.5">
          <Link to="/" className="inline-flex items-center gap-2.5 font-bold text-xl text-brand-600">
            <span className="w-8 h-8 rounded-xl bg-brand-600 text-white flex items-center justify-center text-xs font-extrabold shadow-sm">
              ت ف
            </span>
            {t('appName')}
          </Link>
          <h1 className="text-xl font-extrabold pt-2">{title}</h1>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
        {children}
      </div>
    </div>
  );
}

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { setAuth, setActiveWorkspaceId, locale } = useAppStore();
  const isAr = locale === 'ar';

  const emailRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // Read directly from DOM refs as fallback so browser autofill ALWAYS works on first click!
    const finalEmail = (emailRef.current?.value ?? email).trim();
    const finalPassword = passwordRef.current?.value ?? password;

    if (!finalEmail || !finalPassword) {
      setError(isAr ? 'يرجى إدخال البريد الإلكتروني وكلمة المرور.' : 'Please enter both email and password.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post<any>('/auth/login', { email: finalEmail, password: finalPassword });
      // Reset any stale workspace ID from a previously logged-in user
      setActiveWorkspaceId(null);
      setAuth({ user: res.user, accessToken: res.accessToken, refreshToken: res.refreshToken });
      toast.success(isAr ? `أهلاً بك يا ${res.user.displayName}` : `Welcome back, ${res.user.displayName}`);
      navigate('/app', { replace: true });
    } catch (err: any) {
      setError(err.message || t('auth.loginError'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCard
      title={t('auth.signIn')}
      subtitle={isAr ? 'أدخل بياناتك للوصول إلى مساحات عملك ومشاريعك' : 'Sign in to access your workspaces'}
    >
      {error && (
        <div role="alert" className="p-3 text-sm rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900">
          {error}
        </div>
      )}
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="login-email" className="block text-sm font-semibold mb-1.5">
            {t('auth.email')}
          </label>
          <input
            id="login-email"
            ref={emailRef}
            name="email"
            type="email"
            dir="ltr"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@company.com"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
          />
        </div>
        <div>
          <label htmlFor="login-password" className="block text-sm font-semibold mb-1.5">
            {t('auth.password')}
          </label>
          <div className="relative">
            <input
              id="login-password"
              ref={passwordRef}
              name="password"
              type={showPassword ? 'text' : 'password'}
              dir="ltr"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 pe-10 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-all shadow-sm"
        >
          <LogIn className="w-4 h-4 rtl:rotate-180" />
          {loading ? t('common.loading') : t('auth.signIn')}
        </button>
      </form>
      <div className="flex justify-between text-xs text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
        <Link to="/forgot-password" className="hover:text-brand-600 font-medium">
          {t('auth.forgotPassword')}
        </Link>
        <Link to="/register" className="hover:text-brand-600 font-semibold">
          {t('auth.noAccount')} {t('auth.signUp')}
        </Link>
      </div>
    </AuthCard>
  );
}

export function RegisterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/register', { displayName: displayName.trim(), email: email.trim(), password, locale: 'ar' });
      setMessage(t('auth.accountCreated'));
      setTimeout(() => navigate('/login'), 1200);
    } catch (err: any) {
      setError(err.message || t('auth.registerError'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCard title={t('auth.signUp')}>
      {error && <div className="p-3 text-sm rounded-xl bg-red-50 text-red-700 border border-red-200">{error}</div>}
      {message && <div className="p-3 text-sm rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">{message}</div>}
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-semibold mb-1">{t('auth.displayName')}</label>
          <input
            type="text"
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-semibold mb-1">{t('auth.email')}</label>
          <input
            type="email"
            dir="ltr"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-semibold mb-1">{t('auth.password')}</label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              dir="ltr"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 pe-10 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <p className="text-xs text-slate-400 mt-1">{t('auth.passwordHint')}</p>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-sm disabled:opacity-50 transition-colors"
        >
          {loading ? t('common.loading') : t('auth.signUp')}
        </button>
      </form>
      <div className="text-center text-xs text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
        <Link to="/login" className="hover:text-brand-600 font-semibold">
          {t('auth.hasAccount')} {t('auth.signIn')}
        </Link>
      </div>
    </AuthCard>
  );
}

export function VerifyEmailPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const [token, setToken] = useState(params.get('token') || '');
  const [status, setStatus] = useState('');

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/auth/verify-email', { token: token.trim() });
      setStatus(t('auth.verifySuccess'));
    } catch (err: any) {
      setStatus(err.message || t('auth.verifyError'));
    }
  };

  return (
    <AuthCard title={t('auth.verifyEmail')}>
      <form onSubmit={handleVerify} className="space-y-4">
        <input
          type="text"
          dir="ltr"
          required
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={t('auth.verifyTokenPlaceholder')}
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
        />
        <button type="submit" className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-sm">
          {t('auth.verifyEmail')}
        </button>
      </form>
      {status && <p className="text-sm text-center text-slate-600 dark:text-slate-300">{status}</p>}
    </AuthCard>
  );
}

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post<any>('/auth/forgot-password', { email: email.trim() });
    setMsg(t('auth.resetSent'));
  };

  return (
    <AuthCard title={t('auth.forgotPassword')}>
      <form onSubmit={onSubmit} className="space-y-4">
        <input
          type="email"
          dir="ltr"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={t('auth.email')}
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
        />
        <button type="submit" className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-sm">
          {t('auth.sendResetLink')}
        </button>
      </form>
      {msg && <p className="text-sm text-emerald-600 text-center">{msg}</p>}
    </AuthCard>
  );
}

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const [token, setToken] = useState(params.get('token') || '');
  const [newPassword, setNewPassword] = useState('');
  const [msg, setMsg] = useState('');

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/auth/reset-password', { token: token.trim(), newPassword });
      setMsg(t('auth.resetSuccess'));
    } catch (err: any) {
      setMsg(err.message || t('auth.resetError'));
    }
  };

  return (
    <AuthCard title={t('auth.resetPassword')}>
      <form onSubmit={onSubmit} className="space-y-4">
        <input
          type="text"
          dir="ltr"
          required
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={t('auth.resetTokenPlaceholder')}
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
        />
        <input
          type="password"
          dir="ltr"
          required
          minLength={8}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder={t('auth.newPassword')}
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
        />
        <button type="submit" className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-sm">
          {t('auth.resetPassword')}
        </button>
      </form>
      {msg && <p className="text-sm text-center text-slate-600">{msg}</p>}
    </AuthCard>
  );
}

export function AcceptInvitationPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const setActiveWorkspaceId = useAppStore((s) => s.setActiveWorkspaceId);
  const [token, setToken] = useState(params.get('token') || '');
  const [msg, setMsg] = useState('');

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post<any>(`/invitations/${token.trim()}/accept`);
      setActiveWorkspaceId(res.workspaceId);
      navigate('/app');
    } catch (err: any) {
      setMsg(err.message || t('auth.inviteError'));
    }
  };

  return (
    <AuthCard title={t('auth.acceptInvite')}>
      <form onSubmit={handleAccept} className="space-y-4">
        <input
          type="text"
          dir="ltr"
          required
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={t('auth.inviteTokenPlaceholder')}
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
        />
        <button type="submit" className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-sm">
          {t('auth.acceptInvite')}
        </button>
      </form>
      {msg && <p className="text-sm text-red-600 text-center">{msg}</p>}
    </AuthCard>
  );
}
