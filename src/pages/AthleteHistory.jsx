import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApi } from '../hooks/useApi.js'
import { getHistory } from '../services/trainingService.js'
import { Badge, Card, EmptyState, ErrorAlert, PageHeader, Spinner } from '../components/ui/index.jsx'
import {
  fmtDate, inputCls, labelCls, linkBtn, pageCls, primaryBtn, secondaryBtn,
} from '../components/ui/styles.js'

// Max weight per day for one exercise, drawn as a simple SVG line.
function ProgressChart({ points, name }) {
  const W = 600, H = 200, P = 32
  const ws = points.map((p) => p.weight)
  const min = Math.min(...ws), max = Math.max(...ws)
  const span = max - min || 1
  const x = (i) => P + (i * (W - 2 * P)) / (points.length - 1)
  const y = (w) => H - P - ((w - min) / span) * (H - 2 * P)
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.weight)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img"
         aria-label={`${name} top weight over time, from ${min} to ${max} lb`}>
      <path d={path} fill="none" strokeWidth="2.5" className="stroke-purple-700 dark:stroke-purple-400" />
      {points.map((p, i) => (
        <g key={p.date}>
          <circle cx={x(i)} cy={y(p.weight)} r="4" className="fill-purple-700 dark:fill-purple-400" />
          <title>{`${fmtDate(p.date)}: ${p.weight} lb`}</title>
        </g>
      ))}
      <text x={P} y={14} className="fill-neutral-500 text-[11px]">{max} lb</text>
      <text x={P} y={H - 8} className="fill-neutral-500 text-[11px]">{fmtDate(points[0].date, { month: 'short', day: 'numeric' })}</text>
      <text x={W - P} y={H - 8} textAnchor="end" className="fill-neutral-500 text-[11px]">
        {fmtDate(points[points.length - 1].date, { month: 'short', day: 'numeric' })}
      </text>
    </svg>
  )
}

function groupSets(sets) {
  const m = new Map()
  sets.forEach((s) => {
    if (!m.has(s.exercise_id)) m.set(s.exercise_id, { name: s.exercise, sets: [] })
    m.get(s.exercise_id).sets.push(s)
  })
  return [...m.values()]
}

export default function AthleteHistory() {
  const [filters, setFilters] = useState({ start: '', end: '', exercise: '' })
  const [open, setOpen] = useState(null)
  const { data, loading, error, reload } = useApi(() => getHistory(filters), JSON.stringify(filters))

  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }))
  const filtered = Boolean(filters.start || filters.end || filters.exercise)

  const exerciseName = data?.exercises.find((e) => String(e.id) === filters.exercise)?.name
  const points = useMemo(() => {
    if (!data || !filters.exercise) return []
    const byDate = {}
    data.logs.forEach((l) => l.sets.forEach((s) => {
      if (s.completed && s.weight) byDate[l.date] = Math.max(byDate[l.date] || 0, s.weight)
    }))
    return Object.entries(byDate).sort(([a], [b]) => a.localeCompare(b)).map(([date, weight]) => ({ date, weight }))
  }, [data, filters.exercise])

  const noHistoryAtAll = data && !filtered && data.logs.length === 0 && data.records.length === 0

  return (
    <main className={pageCls}>
      <PageHeader title="History & PRs" subtitle="Review past workouts, track your personal records and watch your lifts progress.">
        <Link to="/athlete/today" className={secondaryBtn}>Today</Link>
      </PageHeader>

      {loading && !data && <Spinner label="Loading your history..." />}
      <ErrorAlert onRetry={reload}>{error}</ErrorAlert>

      {noHistoryAtAll && (
        <EmptyState title="No workouts logged yet"
                    action={<Link to="/athlete/today" className={primaryBtn}>Go to today's workout</Link>}>
          Complete your first workout and your history and PRs will appear here.
        </EmptyState>
      )}

      {data && !noHistoryAtAll && (
        <>
          <section className="mt-8" aria-labelledby="pr-heading">
            <h2 id="pr-heading" className="text-xl font-bold text-purple-900 dark:text-white">Personal records</h2>
            {data.records.length === 0 ? (
              <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">
                No PRs yet — log a completed, weighted set to set your first.
              </p>
            ) : (
              <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.records.map((r) => (
                  <li key={r.id}>
                    <Card className={r.is_new ? 'border-purple-700 dark:border-purple-400' : ''}>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-semibold text-purple-900 dark:text-purple-300">{r.exercise}</h3>
                        {r.is_new && <Badge tone="amber">New PR</Badge>}
                      </div>
                      <p className="mt-2 text-2xl font-bold text-neutral-900 dark:text-white">{r.weight} lb</p>
                      <p className="text-sm text-neutral-600 dark:text-neutral-300">
                        {r.reps} {r.reps === 1 ? 'rep' : 'reps'} · {fmtDate(r.date)}
                      </p>
                      <button type="button" className={`mt-2 ${linkBtn}`}
                              onClick={() => setFilters((f) => ({ ...f, exercise: String(r.exercise_id) }))}>
                        View progress
                      </button>
                    </Card>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mt-10" aria-labelledby="hist-heading">
            <h2 id="hist-heading" className="text-xl font-bold text-purple-900 dark:text-white">Workout history</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-4">
              <div><label htmlFor="f-start" className={labelCls}>From</label>
                <input id="f-start" type="date" className={inputCls} value={filters.start} max={filters.end || undefined} onChange={set('start')} /></div>
              <div><label htmlFor="f-end" className={labelCls}>To</label>
                <input id="f-end" type="date" className={inputCls} value={filters.end} min={filters.start || undefined} onChange={set('end')} /></div>
              <div><label htmlFor="f-ex" className={labelCls}>Exercise</label>
                <select id="f-ex" className={inputCls} value={filters.exercise} onChange={set('exercise')}>
                  <option value="">All exercises</option>
                  {data.exercises.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select></div>
              <div className="flex items-end">
                <button type="button" className={secondaryBtn} disabled={!filtered}
                        onClick={() => setFilters({ start: '', end: '', exercise: '' })}>Clear filters</button>
              </div>
            </div>

            {filters.exercise && (
              <Card className="mt-4">
                <h3 className="font-semibold text-purple-900 dark:text-purple-300">{exerciseName} — top weight per session</h3>
                {points.length >= 2
                  ? <ProgressChart points={points} name={exerciseName} />
                  : <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">Log at least two sessions with this exercise to see a progress chart.</p>}
              </Card>
            )}

            {data.logs.length === 0 ? (
              <EmptyState title="No workouts match these filters">Try widening the date range.</EmptyState>
            ) : (
              <ul className="mt-4 space-y-3">
                {data.logs.map((l) => {
                  const isOpen = open === l.id
                  return (
                    <li key={l.id}>
                      <Card>
                        <button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
                                aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : l.id)}>
                          <span>
                            <span className="font-semibold text-purple-900 dark:text-purple-300">{l.workout}</span>
                            <span className="ml-2 text-sm text-neutral-600 dark:text-neutral-300">{fmtDate(l.date)}</span>
                          </span>
                          <span className="flex items-center gap-2">
                            {l.duration_minutes != null && <Badge>{l.duration_minutes} min</Badge>}
                            <Badge tone={l.completed ? 'green' : 'amber'}>{l.completed ? 'Completed' : 'Incomplete'}</Badge>
                            <span aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
                          </span>
                        </button>
                        {isOpen && (
                          <div className="mt-4 space-y-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                            {l.sets.length === 0 && <p className="text-sm text-neutral-600 dark:text-neutral-300">No sets were logged.</p>}
                            {groupSets(l.sets).map((g) => (
                              <div key={g.name}>
                                <h4 className="text-sm font-semibold text-neutral-900 dark:text-white">{g.name}</h4>
                                <table className="mt-1 w-full text-sm">
                                  <thead><tr className="text-left text-xs text-neutral-500">
                                    <th className="py-1 pr-2 font-medium">Set</th><th className="font-medium">Weight</th><th className="font-medium">Reps</th><th className="font-medium">Status</th></tr></thead>
                                  <tbody className="text-neutral-700 dark:text-neutral-300">
                                    {g.sets.map((s) => (
                                      <tr key={s.id}>
                                        <td className="py-1 pr-2">{s.set_number}</td>
                                        <td>{s.weight != null ? `${s.weight} lb` : '—'}</td>
                                        <td>{s.reps}</td>
                                        <td>{s.completed ? '✓' : 'skipped'}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            ))}
                            {l.notes && <p className="text-sm italic text-neutral-600 dark:text-neutral-300">“{l.notes}”</p>}
                          </div>
                        )}
                      </Card>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  )
}
