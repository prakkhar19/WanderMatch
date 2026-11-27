import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/format';

type Kind = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  kind: Kind;
  message: string;
  link?: string;
}
interface ToastApi {
  success: (message: string) => void;
  error: (messageOrError: unknown) => void;
  info: (message: string, link?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);
  const navigate = useNavigate();

  const dismiss = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), []);
  const push = useCallback(
    (kind: Kind, message: string, link?: string) => {
      const id = ++counter.current;
      setItems((list) => [...list.slice(-3), { id, kind, message, ...(link ? { link } : {}) }]);
      window.setTimeout(() => dismiss(id), kind === 'error' ? 7000 : 4500);
    },
    [dismiss],
  );
  const value = useMemo<ToastApi>(
    () => ({
      success: (message) => push('success', message),
      error: (e) => push('error', typeof e === 'string' ? e : errorMessage(e)),
      info: (message, link) => push('info', message, link),
    }),
    [push],
  );

  const icons = { success: CheckCircle2, error: XCircle, info: Info };
  const iconTone = { success: 'text-emerald-400', error: 'text-red-400', info: 'text-brand-300' };
  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Polite live region: announcements never interrupt what a screen-reader user is doing. */}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-[100] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:items-end"
      >
        {items.map((t) => {
          const Icon = icons[t.kind];
          return (
            <div
              key={t.id}
              role={t.kind === 'error' ? 'alert' : 'status'}
              className="pointer-events-auto flex w-full max-w-sm animate-rise items-start gap-3 rounded-2xl bg-ink-900 px-4 py-3.5 text-sm text-white shadow-lift"
            >
              <Icon className={cn('mt-0.5 size-5 shrink-0', iconTone[t.kind])} aria-hidden />
              {t.link ? (
                <button
                  type="button"
                  className="flex-1 text-left leading-5 underline-offset-2 hover:underline"
                  onClick={() => {
                    navigate(t.link!);
                    dismiss(t.id);
                  }}
                >
                  {t.message}
                </button>
              ) : (
                <p className="flex-1 leading-5">{t.message}</p>
              )}
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(t.id)}
                className="rounded-full p-0.5 text-white/60 hover:text-white"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
