import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BarChart3, CheckCircle2, Globe, Kanban, Lock, Zap } from 'lucide-react';
import { useAppStore } from '../store/app.store';

export function LandingPage() {
  const { t } = useTranslation();
  const { locale, setLocale, user } = useAppStore();

  const features = [
    { icon: Kanban, title: t('landing.f1Title'), desc: t('landing.f1Desc') },
    { icon: Lock, title: t('landing.f2Title'), desc: t('landing.f2Desc') },
    { icon: Zap, title: t('landing.f3Title'), desc: t('landing.f3Desc') },
    { icon: BarChart3, title: t('landing.f4Title'), desc: t('landing.f4Desc') },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-2.5 font-bold text-xl text-brand-600">
          <div className="w-8 h-8 rounded-lg bg-brand-600 text-white flex items-center justify-center text-sm font-extrabold">
            TF
          </div>
          {t('appName')}
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setLocale(locale === 'en' ? 'ar' : 'en')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Globe className="w-3.5 h-3.5" />
            {locale === 'en' ? 'العربية' : 'EN'}
          </button>
          {user ? (
            <Link to="/app" className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium">
              {t('nav.openWorkspace')}
            </Link>
          ) : (
            <>
              <Link to="/login" className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                {t('auth.signIn')}
              </Link>
              <Link to="/register" className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium">
                {t('auth.signUp')}
              </Link>
            </>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-20 space-y-20">
        <section className="text-center max-w-3xl mx-auto space-y-6">
          <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-xs font-semibold bg-brand-50 text-brand-700 dark:bg-brand-600/20 dark:text-brand-300">
            <CheckCircle2 className="w-3.5 h-3.5" /> {t('landing.badge')}
          </span>
          <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight leading-tight">
            {t('landing.heroTitle')}
          </h1>
          <p className="text-lg text-slate-600 dark:text-slate-400 leading-relaxed">
            {t('landing.heroDesc')}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
            <Link
              to="/register"
              className="px-6 py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold shadow-sm transition-colors"
            >
              {t('landing.getStarted')}
            </Link>
            <Link
              to="/login"
              className="px-6 py-3 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold transition-colors"
            >
              {t('auth.signIn')}
            </Link>
          </div>
        </section>

        <section id="features" className="grid md:grid-cols-2 gap-6">
          {features.map((f) => {
            const Icon = f.icon;
            return (
              <div
                key={f.title}
                className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-brand-300 dark:hover:border-brand-700 transition-colors space-y-3"
              >
                <div className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-brand-600/20 text-brand-600 flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h2 className="text-lg font-bold">{f.title}</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{f.desc}</p>
              </div>
            );
          })}
        </section>
      </main>
    </div>
  );
}
