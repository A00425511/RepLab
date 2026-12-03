// Class strings copied from ExerciseLibrary so new pages match the existing look.
export const inputCls =
  'w-full rounded border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-purple-700 focus:outline-none focus:ring-1 focus:ring-purple-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white'
export const labelCls =
  'mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300'
export const primaryBtn =
  'rounded bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-900 disabled:opacity-50 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400'
export const secondaryBtn =
  'rounded border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-900'
export const dangerBtn =
  'rounded bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50'
export const linkBtn =
  'text-sm font-medium text-purple-700 hover:text-purple-900 dark:text-purple-300 dark:hover:text-purple-200'
export const pageCls = 'mx-auto max-w-6xl px-4 py-8 sm:py-10'
export const h1Cls = 'text-3xl font-extrabold tracking-tight text-purple-900 sm:text-4xl dark:text-white'
export const cardCls =
  'rounded-xl border border-neutral-200 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/40 dark:shadow-none'

export function iso(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
export function parseISO(s) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export function fmtDate(s, opts = { month: 'short', day: 'numeric', year: 'numeric' }) {
  return parseISO(s).toLocaleDateString(undefined, opts)
}
