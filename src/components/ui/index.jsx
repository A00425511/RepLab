import { useEffect } from 'react'
import { cardCls, dangerBtn, h1Cls, secondaryBtn } from './styles.js'

export function Card({ className = '', children, ...rest }) {
  return <div className={`${cardCls} ${className}`} {...rest}>{children}</div>
}

const badgeTones = {
  purple: 'bg-purple-50 text-purple-900 dark:bg-purple-950 dark:text-purple-300',
  neutral: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  green: 'bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-300',
  red: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300',
  amber: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
}
export function Badge({ tone = 'neutral', children }) {
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${badgeTones[tone]}`}>
      {children}
    </span>
  )
}

// Page title block: heading, one-line description, and action buttons.
export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className={h1Cls}>{title}</h1>
        {subtitle && <p className="mt-1 max-w-xl text-neutral-600 dark:text-neutral-300">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  )
}

export function Spinner({ label = 'Loading...' }) {
  return <p role="status" className="mt-8 text-neutral-600 dark:text-neutral-300">{label}</p>
}

export function ErrorAlert({ children, onRetry }) {
  if (!children) return null
  return (
    <p role="alert" className="mt-4 rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
      {children}
      {onRetry && (
        <button type="button" onClick={onRetry} className="ml-3 font-semibold underline">Retry</button>
      )}
    </p>
  )
}

export function SuccessAlert({ children }) {
  if (!children) return null
  return (
    <p role="status" className="mt-4 rounded bg-green-50 px-3 py-2 text-sm text-green-800 dark:bg-green-950 dark:text-green-300">
      {children}
    </p>
  )
}

export function EmptyState({ title, children, action }) {
  return (
    <Card className="mt-6 text-center">
      <h2 className="font-semibold text-purple-900 dark:text-purple-300">{title}</h2>
      {children && <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </Card>
  )
}

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
         onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title}
           className="max-h-[90vh] w-full overflow-y-auto rounded-t-xl border border-neutral-200 bg-white p-5 sm:max-w-lg sm:rounded-xl dark:border-neutral-800 dark:bg-neutral-950">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-xl font-bold text-purple-900 dark:text-white">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close"
                  className="rounded px-2 text-2xl leading-none text-neutral-500 hover:text-neutral-900 dark:hover:text-white">×</button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  )
}

export function ConfirmDialog({ title, message, confirmLabel = 'Delete', busy, onConfirm, onCancel }) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="text-sm text-neutral-700 dark:text-neutral-300">{message}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className={secondaryBtn} onClick={onCancel}>Cancel</button>
        <button type="button" className={dangerBtn} disabled={busy} onClick={onConfirm}>
          {busy ? 'Working...' : confirmLabel}
        </button>
      </div>
    </Modal>
  )
}

export function ProgressBar({ value, label }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <div>
      <div className="flex justify-between text-sm text-neutral-600 dark:text-neutral-300">
        <span>{label}</span><span>{pct}%</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800"
           role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full bg-purple-700 transition-all dark:bg-purple-400" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

