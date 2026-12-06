import React from 'react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';

interface Props {
  children: React.ReactNode;
  variant?: 'page' | 'modal';
  onClose?: () => void;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): State {
    const msg =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
          ? error
          : 'حدث خطأ غير متوقع أثناء عرض المحتوى';
    return { hasError: true, errorMessage: msg };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    // Keep error visible in DevTools for debugging without crashing the whole tree
    console.error('[TeamForge ErrorBoundary]', error, info?.componentStack);
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isAr = typeof document !== 'undefined' ? document.documentElement.lang !== 'en' : true;
    const isModal = this.props.variant === 'modal';

    const card = (
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl p-6 sm:p-8 w-full max-w-md border border-slate-200 dark:border-slate-800 shadow-2xl text-center space-y-4"
      >
        <div className="w-12 h-12 mx-auto rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 flex items-center justify-center">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h3 className="font-bold text-base">
            {isAr ? 'حدث خطأ أثناء عرض هذه النافذة' : 'Something went wrong'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed break-words">
            {this.state.errorMessage}
          </p>
        </div>
        <div className="flex items-center justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={this.handleReset}
            className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {isAr ? 'إعادة المحاولة' : 'Try Again'}
          </button>
          {isModal && this.props.onClose ? (
            <button
              type="button"
              onClick={() => {
                this.handleReset();
                this.props.onClose?.();
              }}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold inline-flex items-center gap-1 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              {isAr ? 'إغلاق' : 'Close'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold transition-colors"
            >
              {isAr ? 'تحديث الصفحة' : 'Reload Page'}
            </button>
          )}
        </div>
      </div>
    );

    if (isModal) {
      return (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => {
            this.handleReset();
            this.props.onClose?.();
          }}
        >
          {card}
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
        {card}
      </div>
    );
  }
}
