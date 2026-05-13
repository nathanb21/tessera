import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState
} from 'react'

export type ToastKind = 'success' | 'info' | 'error'

interface ToastAction {
  label: string
  onClick: () => void
}

export interface Toast {
  id: string
  kind: ToastKind
  message: string
  duration: number
  action?: ToastAction
}

interface ToastContextValue {
  toasts: Toast[]
  show: (opts: Omit<Toast, 'id' | 'duration'> & { duration?: number }) => string
  dismiss: (id: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: ReactNode }): JSX.Element {
  const [toasts, setToasts] = useState<Toast[]>([])
  const idCounter = useRef(0)

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const show = useCallback(
    (opts: Omit<Toast, 'id' | 'duration'> & { duration?: number }): string => {
      idCounter.current += 1
      const id = `toast-${Date.now()}-${idCounter.current}`
      const duration = opts.duration ?? 6000
      setToasts((prev) => [...prev, { ...opts, id, duration }])
      if (duration > 0) {
        setTimeout(() => dismiss(id), duration)
      }
      return id
    },
    [dismiss]
  )

  const value = useMemo<ToastContextValue>(() => ({ toasts, show, dismiss }), [toasts, show, dismiss])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <Toaster toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  )
}

function Toaster({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: string) => void }): JSX.Element {
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2">
      {toasts.map((t) => (
        <ToastCard key={t.id} toast={t} onDismiss={() => onDismiss(t.id)} />
      ))}
    </div>
  )
}

function ToastCard({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }): JSX.Element {
  const stylesByKind: Record<ToastKind, string> = {
    success: 'border-emerald-300 bg-emerald-50/95 text-emerald-950',
    info: 'border-hairline bg-cream/98 text-navy',
    error: 'border-red-300 bg-red-50/95 text-red-900'
  }
  const dotByKind: Record<ToastKind, string> = {
    success: 'bg-emerald-600',
    info: 'bg-navy',
    error: 'bg-red-600'
  }
  return (
    <div
      className={`toast pointer-events-auto flex items-start gap-3 rounded-md border px-3 py-2.5 shadow-2 ${stylesByKind[toast.kind]}`}
      role="status"
      aria-live="polite"
    >
      <span
        className={`mt-1.5 inline-block h-1.5 w-1.5 shrink-0 rounded-full ${dotByKind[toast.kind]}`}
        aria-hidden
      />
      <div className="min-w-0 flex-1 text-sm leading-snug">{toast.message}</div>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action?.onClick()
            onDismiss()
          }}
          className="shrink-0 rounded-sm px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em] hover:bg-paper-deep"
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 self-start text-base leading-none opacity-60 hover:opacity-100"
        aria-label="Dismiss"
      >
        ×
      </button>
    </div>
  )
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>')
  return ctx
}
