'use client';

import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useT } from '@/lib/i18n/client';
import { Button } from './button';
import { MixedText } from './values';

type Toast = {
  text: string;
  /** A problem stays until it is closed. */
  tone?: 'success' | 'problem';
  /** Usually undo. */
  action?: { label: string; onSelect: () => void };
};

const SHOW_MS = 6000;
const SHOW_WITH_ACTION_MS = 12_000;

const ToastContext = createContext<((toast: Toast) => void) | null>(null);

/** Shows a short message about something that has just happened. */
export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast() needs ToastProvider');
  return show;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const [toasts, setToasts] = useState<(Toast & { id: number })[]>([]);
  const show = useCallback(
    // At most three, so that they never cover the page.
    (toast: Toast) =>
      setToasts((all) => [...all, { ...toast, id: (all.at(-1)?.id ?? 0) + 1 }].slice(-3)),
    [],
  );
  const close = useCallback((id: number) => setToasts((all) => all.filter((x) => x.id !== id)), []);
  return (
    <ToastContext value={show}>
      {children}
      {/* The region is always in the page, or a screen reader would miss the first message. */}
      <section
        aria-label={t('ui.toast.region')}
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-20 z-50 grid justify-items-center gap-2 lg:bottom-6"
      >
        {toasts.map((toast) => (
          <ToastCard key={toast.id} toast={toast} onClose={close} />
        ))}
      </section>
    </ToastContext>
  );
}

function ToastCard({
  toast,
  onClose,
}: {
  toast: Toast & { id: number };
  onClose: (id: number) => void;
}) {
  const t = useT();
  const [paused, setPaused] = useState(false);
  const { id, action, tone = 'success' } = toast;

  // Nobody loses a message while reading it or reaching for its button.
  useEffect(() => {
    if (paused || tone === 'problem') return;
    const timer = setTimeout(() => onClose(id), action ? SHOW_WITH_ACTION_MS : SHOW_MS);
    return () => clearTimeout(timer);
  }, [paused, tone, action, id, onClose]);

  const Icon = tone === 'problem' ? CircleAlert : CircleCheck;
  return (
    <div
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-md border border-border bg-surface-1 py-1 ps-4 pe-1 text-sm shadow-float"
    >
      <Icon
        aria-hidden
        className={`size-5 shrink-0 ${tone === 'problem' ? 'text-danger' : 'text-success'}`}
      />
      <p className="grow py-2">
        <MixedText>{toast.text}</MixedText>
      </p>
      {action && (
        <Button
          variant="quiet"
          onClick={() => {
            action.onSelect();
            onClose(id);
          }}
        >
          {action.label}
        </Button>
      )}
      <Button
        variant="quiet"
        aria-label={t('ui.close')}
        title={t('ui.close')}
        onClick={() => onClose(id)}
        className="w-control px-0"
      >
        <X aria-hidden />
      </Button>
    </div>
  );
}
