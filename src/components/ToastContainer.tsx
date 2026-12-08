import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

/** トースト通知の種別 */
export type ToastVariant = 'success' | 'error' | 'info';

/** トーストデータ構造 */
export interface ToastMessage {
  id: string;
  message: string;
  variant: ToastVariant;
}

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

const VARIANT_STYLES: Record<
  ToastVariant,
  { bg: string; iconColor: string; Icon: typeof CheckCircle2 }
> = {
  success: {
    bg: 'bg-slate-900/95 text-white border-emerald-500/40',
    iconColor: 'text-emerald-400',
    Icon: CheckCircle2,
  },
  error: {
    bg: 'bg-rose-950/95 text-white border-rose-400/40',
    iconColor: 'text-rose-400',
    Icon: AlertCircle,
  },
  info: {
    bg: 'bg-slate-900/95 text-white border-sky-400/40',
    iconColor: 'text-sky-400',
    Icon: Info,
  },
};

/**
 * アプリ内トースト通知コンテナ（window.alert の代替）
 */
export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-3 z-[70] mx-auto flex w-full max-w-[420px] flex-col gap-2 px-4"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const style = VARIANT_STYLES[toast.variant];
          const Icon = style.Icon;
          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.96 }}
              transition={{ duration: 0.2 }}
              className={`pointer-events-auto flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-medium shadow-lg backdrop-blur-md ${style.bg}`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${style.iconColor}`} />
              <span className="flex-1 leading-snug">{toast.message}</span>
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label="通知を閉じる"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
