import React, {
  Component,
  createContext,
  type ErrorInfo,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  Info,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { translations } from '../../i18n/translations';
import { reportClientError } from '../../lib/api';
import type { SaveStatus } from '../../lib/reliability';
import { Button, Card } from './Primitives';

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'success' | 'info' | 'warning' | 'danger';
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, 'id'>) => string;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue>({
  pushToast: () => '',
  dismissToast: () => {},
});

export const useToast = () => useContext(ToastContext);

export const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
      const duration = toast.durationMs ?? (toast.onAction ? 6500 : 4200);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, duration);
      return id;
    },
    []
  );

  const value = useMemo(() => ({ pushToast, dismissToast }), [dismissToast, pushToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </ToastContext.Provider>
  );
};

export const ToastContainer: React.FC<{
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  const { t } = useLanguage();
  if (toasts.length === 0) return null;

  const toneStyles: Record<NonNullable<ToastItem['tone']>, { wrap: string; icon: ReactNode }> = {
    success: {
      wrap: 'bg-surface border-present/45 text-ink',
      icon: <CheckCircle2 className="w-5 h-5 text-present shrink-0" aria-hidden="true" />,
    },
    info: {
      wrap: 'bg-surface border-violet/45 text-ink',
      icon: <Info className="w-5 h-5 text-violet shrink-0" aria-hidden="true" />,
    },
    warning: {
      wrap: 'bg-surface border-late/45 text-ink',
      icon: <AlertTriangle className="w-5 h-5 text-late shrink-0" aria-hidden="true" />,
    },
    danger: {
      wrap: 'bg-surface border-absent/45 text-ink',
      icon: <AlertCircle className="w-5 h-5 text-absent shrink-0" aria-hidden="true" />,
    },
  };

  return (
    <div
      aria-live="polite"
      className="no-print fixed bottom-24 lg:bottom-6 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 sm:w-[390px] pointer-events-none"
    >
      {toasts.map((item) => {
        const st = toneStyles[item.tone ?? 'success'];
        return (
          <div
            key={item.id}
            role="status"
            className={`pointer-events-auto rc-animate-confirm rc-shadow-float flex items-center justify-between gap-3 px-4 py-3 rounded-[16px] border ${st.wrap}`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {st.icon}
              <p className="text-[14px] font-semibold leading-snug">{item.message}</p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {item.actionLabel && item.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    item.onAction?.();
                    onDismiss(item.id);
                  }}
                  className="min-h-[36px] px-3 py-1 rounded-full bg-violet text-white text-[13px] font-bold hover:bg-violet-hover cursor-pointer active:scale-[0.97]"
                >
                  {item.actionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => onDismiss(item.id)}
                aria-label={t.common.dismiss}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full text-ink-muted hover:bg-surface-subtle hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  maxWidth?: string;
}> = ({ open, onClose, title, children, maxWidth = 'max-w-lg' }) => {
  const { t } = useLanguage();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] flex flex-col bg-surface rounded-[20px] border border-line-strong rc-shadow-float overflow-hidden rc-animate-confirm`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <h2 className="font-display text-[19px] font-bold text-ink">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.closeModal}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-ink-muted hover:bg-surface-subtle hover:text-ink cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
}> = ({ open, title, message, confirmLabel, danger = false, onConfirm, onCancel, busy }) => {
  const { t } = useLanguage();
  return (
    <Modal open={open} onClose={onCancel} title={title} maxWidth="max-w-md">
      <div className="space-y-5">
        <div className="flex items-start gap-3">
          <AlertTriangle
            className={`w-6 h-6 shrink-0 mt-0.5 ${danger ? 'text-absent' : 'text-late'}`}
            aria-hidden="true"
          />
          <p className="text-[16px] text-ink leading-relaxed">{message}</p>
        </div>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {t.common.cancel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={busy}>
            {confirmLabel ?? t.common.confirm}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => {
  const { t } = useLanguage();
  return (
    <div className="space-y-3" aria-busy="true" aria-label={t.common.loading}>
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-16 rounded-[16px] bg-surface-subtle border border-line animate-pulse"
        />
      ))}
    </div>
  );
};

export const EmptyState: React.FC<{
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}> = ({ icon, title, description, action }) => (
  <Card className="p-8 text-center flex flex-col items-center justify-center gap-3">
    <div className="w-12 h-12 rounded-[14px] bg-violet-soft text-violet-ink flex items-center justify-center border border-line">
      {icon ?? <Info className="w-6 h-6" />}
    </div>
    <h3 className="font-display text-[18px] font-bold text-ink">{title}</h3>
    <p className="text-[15px] text-ink-muted max-w-md">{description}</p>
    {action && <div className="mt-2">{action}</div>}
  </Card>
);

export const ErrorBanner: React.FC<{ message: string; onRetry?: () => void }> = ({ message, onRetry }) => {
  const { t } = useLanguage();
  return (
    <div
      role="alert"
      className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-[16px] bg-absent-soft border border-absent/35 text-absent-ink"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-absent" aria-hidden="true" />
        <p className="text-[15px] font-medium">{message}</p>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RefreshCw className="w-4 h-4" />
          {t.common.retry}
        </Button>
      )}
    </div>
  );
};

export const SuccessBanner: React.FC<{ message: string }> = ({ message }) => (
  <div
    role="status"
    className="no-print rc-animate-confirm flex items-center gap-2.5 p-4 rounded-[16px] bg-present-soft border border-present/35 text-present-ink text-[15px] font-medium"
  >
    <CheckCircle2 className="w-5 h-5 shrink-0 text-present" aria-hidden="true" />
    <span>{message}</span>
  </div>
);

export const SaveStateIndicator: React.FC<{
  status: SaveStatus;
  onRetry?: () => void;
  className?: string;
}> = ({ status, onRetry, className = '' }) => {
  const { t } = useLanguage();
  if (status === 'idle') return null;

  if (status === 'saving') {
    return (
      <span
        role="status"
        className={`inline-flex items-center gap-1.5 text-[13px] font-semibold text-violet-ink ${className}`}
      >
        <Loader2 className="w-3.5 h-3.5 animate-spin text-violet" aria-hidden="true" />
        <span>{t.reliability.saving}</span>
      </span>
    );
  }
  if (status === 'saved') {
    return (
      <span
        role="status"
        className={`inline-flex items-center gap-1.5 text-[13px] font-semibold text-present-ink ${className}`}
      >
        <CheckCircle2 className="w-3.5 h-3.5 text-present" aria-hidden="true" />
        <span>{t.reliability.saved}</span>
      </span>
    );
  }
  if (status === 'saved_local') {
    return (
      <span
        role="status"
        className={`inline-flex items-center gap-1.5 text-[13px] font-semibold text-late-ink ${className}`}
      >
        <CloudOff className="w-3.5 h-3.5 text-late" aria-hidden="true" />
        <span>{t.reliability.savedOnDevice}</span>
      </span>
    );
  }
  return (
    <span
      role="alert"
      className={`inline-flex items-center gap-2 text-[13px] font-semibold text-absent-ink ${className}`}
    >
      <AlertCircle className="w-3.5 h-3.5 text-absent shrink-0" aria-hidden="true" />
      <span>{t.reliability.saveFailed}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="underline font-bold hover:opacity-80 cursor-pointer min-h-[32px] px-1"
        >
          {t.reliability.retrySave}
        </button>
      )}
    </span>
  );
};

export const PartialDataBanner: React.FC<{
  count: number;
  label: string;
  hasMore: boolean;
  loading?: boolean;
  onLoadMore: () => void;
}> = ({ count, label, hasMore, loading = false, onLoadMore }) => {
  const { t } = useLanguage();
  if (!hasMore) return null;
  return (
    <div
      role="status"
      className="no-print flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-[14px] bg-late-soft border border-late/35 text-late-ink text-[14px]"
    >
      <div className="flex items-center gap-2 font-medium">
        <Info className="w-4 h-4 shrink-0 text-late" aria-hidden="true" />
        <span>
          {t.reliability.partialDataNotice
            .replace('{count}', String(count))
            .replace('{label}', label)}
        </span>
      </div>
      <Button variant="secondary" size="sm" onClick={onLoadMore} disabled={loading}>
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
        )}
        <span>{loading ? t.reliability.loadingMore : t.reliability.loadMore}</span>
      </Button>
    </div>
  );
};

interface ErrorBoundaryProps {
  children: ReactNode;
  inline?: boolean;
  screenName?: string;
  resetKey?: string | number;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const route = this.props.screenName
      ? `${window.location.pathname}#${this.props.screenName}`
      : window.location.pathname;
    void reportClientError(
      'REACT_BOUNDARY',
      `${error.name}: ${error.message} | ${info.componentStack?.slice(0, 120) ?? ''}`,
      route
    );
  }

  render() {
    if (this.state.hasError) {
      let lang: 'en' | 'km' = 'en';
      try {
        const stored = localStorage.getItem('smart_attendance_lang');
        if (stored === 'km') lang = 'km';
      } catch {
        // default to en
      }
      const copy = translations[lang].common;
      const rel = translations[lang].reliability;

      if (this.props.inline) {
        return (
          <Card className="p-8 text-center space-y-4 max-w-lg mx-auto my-6">
            <div className="w-12 h-12 mx-auto rounded-[14px] bg-absent-soft text-absent flex items-center justify-center border border-absent/30">
              <AlertTriangle className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="font-display text-[20px] font-bold text-ink">{rel.screenErrorTitle}</h2>
            <p className="text-[15px] text-ink-muted">{rel.screenErrorBody}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => this.setState({ hasError: false })}>
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                {rel.tryAgain}
              </Button>
              <Button variant="secondary" onClick={() => window.location.reload()}>
                {copy.reloadApp}
              </Button>
            </div>
          </Card>
        );
      }

      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-paper">
          <Card className="max-w-md w-full p-6 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-[14px] bg-absent-soft text-absent flex items-center justify-center border border-absent/30">
              <AlertTriangle className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="font-display text-[20px] font-bold text-ink">{copy.somethingWentWrong}</h1>
            <p className="text-[15px] text-ink-muted">{copy.unexpectedErrorBody}</p>
            <Button onClick={() => window.location.reload()}>
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              {copy.reloadApp}
            </Button>
          </Card>
        </div>
      );
    }
    return this.props.children;
  }
}
