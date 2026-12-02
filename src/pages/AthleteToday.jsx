import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApi } from '../hooks/useApi.js'
import {
  finishWorkout, getToday, saveLogSet, startWorkout, errorMessage,
} from '../services/trainingService.js'
import {
  Badge, Card, EmptyState, ErrorAlert, ProgressBar, Spinner, SuccessAlert,
} from '../components/ui/index.jsx'
import {
  h1Cls, inputCls, pageCls, primaryBtn, secondaryBtn, fmtDate,
} from '../components/ui/styles.js'

const keyOf = (weId, n) => `${weId}:${n}`

function initialSets(session) {
  const saved = {}
  ;(session.log?.sets || []).forEach((s) => { saved[keyOf(s.workout_exercise, s.set_number)] = s })
  const out = {}
  session.workout.exercises.forEach((we) => {
    for (let n = 1; n <= we.sets; n++) {
      const s = saved[keyOf(we.id, n)]
      out[keyOf(we.id, n)] = {
        id: s?.id,
        reps: s ? String(s.reps) : String(we.reps),
        weight: s ? (s.weight ?? '') : (we.target_weight ?? ''),
        completed: s?.completed || false,
        logged: Boolean(s),
      }
    }
  })
  return out
}

function SessionCard({ session }) {
  const { workout } = session
  const [log, setLog] = useState(session.log)
  const [sets, setSets] = useState(() => initialSets(session))
  const [busyKey, setBusyKey] = useState('')
  const [error, setError] = useState('')
  const [notes, setNotes] = useState(session.log?.notes || '')
  const [finishing, setFinishing] = useState(false)

  const total = Object.keys(sets).length
  const done = Object.values(sets).filter((s) => s.completed).length
  const finished = Boolean(log?.completed)

  function edit(key, field, value) {
    setSets((p) => ({ ...p, [key]: { ...p[key], [field]: value } }))
  }

  async function ensureLog() {
    if (log) return log
    const created = await startWorkout(workout.id)
    setLog(created)
    return created
  }

  async function persist(weId, n, completed) {
    const key = keyOf(weId, n)
    const s = sets[key]
    const reps = parseInt(s.reps, 10)
    const weight = s.weight === '' ? null : Number(s.weight)
    if (!Number.isInteger(reps) || reps < 0) { setError('Enter a valid number of reps.'); return false }
    if (weight !== null && (Number.isNaN(weight) || weight < 0)) { setError('Enter a valid weight.'); return false }
    setBusyKey(key); setError('')
    try {
      const l = await ensureLog()
      const saved = await saveLogSet({
        id: s.id, workout_log: l.id, workout_exercise: weId,
        set_number: n, reps, weight, completed,
      })
      setSets((p) => ({ ...p, [key]: { ...p[key], id: saved.id, completed: saved.completed, logged: true } }))
      return true
    } catch (e) {
      setError(errorMessage(e, 'Could not save this set.'))
      return false
    } finally {
      setBusyKey('')
    }
  }

  async function completeExercise(we) {
    for (let n = 1; n <= we.sets; n++) {
      if (!sets[keyOf(we.id, n)].completed) {
        if (!(await persist(we.id, n, true))) return
      }
    }
  }

  async function finish() {
    setFinishing(true); setError('')
    try {
      const l = await ensureLog()
      setLog(await finishWorkout(l.id, notes))
    } catch (e) {
      setError(errorMessage(e, 'Could not finish the workout.'))
    } finally {
      setFinishing(false)
    }
  }

  return (
    <section className="mt-6">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-2xl font-bold text-purple-900 dark:text-white">{workout.name}</h2>
            <p className="text-sm text-neutral-600 dark:text-neutral-300">
              {session.program.name} · {fmtDate(session.date, { weekday: 'long', month: 'long', day: 'numeric' })}
            </p>
          </div>
          {finished ? <Badge tone="green">Workout complete</Badge> : <Badge tone="purple">In progress</Badge>}
        </div>
        {workout.description && (
          <p className="mt-3 text-sm text-neutral-700 dark:text-neutral-300">{workout.description}</p>
        )}
        <div className="mt-4"><ProgressBar value={total ? (done / total) * 100 : 0} label={`${done} of ${total} sets completed`} /></div>
      </Card>

      <ErrorAlert>{error}</ErrorAlert>

      <ul className="mt-4 space-y-4">
        {workout.exercises.map((we) => {
          const exDone = Array.from({ length: we.sets }, (_, i) => sets[keyOf(we.id, i + 1)].completed).every(Boolean)
          return (
            <li key={we.id}>
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-purple-900 dark:text-purple-300">{we.exercise.name}</h3>
                  {exDone && <Badge tone="green">Exercise done</Badge>}
                </div>
                {(we.notes || we.exercise.description) && (
                  <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">{we.notes || we.exercise.description}</p>
                )}
                <div className="mt-3 flex flex-wrap gap-2" aria-label="Prescribed target">
                  <Badge tone="purple">Target: {we.sets} × {we.reps}</Badge>
                  {we.target_weight != null && <Badge tone="purple">{we.target_weight} kg</Badge>}
                  {we.rest_seconds != null && <Badge tone="neutral">Rest {we.rest_seconds}s</Badge>}
                </div>

                <div className="mt-4 space-y-2">
                  <div className="hidden grid-cols-[3rem_1fr_1fr_auto] gap-2 text-xs font-medium text-neutral-500 sm:grid">
                    <span>Set</span><span>Weight (kg)</span><span>Reps</span><span />
                  </div>
                  {Array.from({ length: we.sets }, (_, i) => i + 1).map((n) => {
                    const key = keyOf(we.id, n)
                    const s = sets[key]
                    return (
                      <div key={key}
                           className={`grid grid-cols-[3rem_1fr_1fr] items-center gap-2 rounded-lg p-2 sm:grid-cols-[3rem_1fr_1fr_auto] ${s.completed ? 'bg-green-50 dark:bg-green-950/40' : ''}`}>
                        <span className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">#{n}</span>
                        <input type="number" inputMode="decimal" min="0" step="0.5" className={inputCls}
                               aria-label={`Set ${n} weight`} value={s.weight} disabled={finished}
                               placeholder={we.target_weight != null ? String(we.target_weight) : 'kg'}
                               onChange={(e) => edit(key, 'weight', e.target.value)} />
                        <input type="number" inputMode="numeric" min="0" className={inputCls}
                               aria-label={`Set ${n} reps`} value={s.reps} disabled={finished}
                               onChange={(e) => edit(key, 'reps', e.target.value)} />
                        <button type="button" disabled={finished || busyKey === key}
                                aria-pressed={s.completed}
                                onClick={() => persist(we.id, n, !s.completed)}
                                className={`col-span-3 sm:col-span-1 ${s.completed ? secondaryBtn : primaryBtn}`}>
                          {busyKey === key ? 'Saving...' : s.completed ? '✓ Done (undo)' : 'Mark done'}
                        </button>
                      </div>
                    )
                  })}
                </div>
                {!finished && !exDone && (
                  <button type="button" className={`mt-3 ${secondaryBtn}`} onClick={() => completeExercise(we)}>
                    Complete exercise
                  </button>
                )}
              </Card>
            </li>
          )
        })}
      </ul>

      {!finished ? (
        <Card className="mt-4">
          <label htmlFor={`notes-${workout.id}`} className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">Workout notes (optional)</label>
          <textarea id={`notes-${workout.id}`} rows={2} className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <button type="button" className={`mt-3 ${primaryBtn}`} disabled={finishing} onClick={finish}>
            {finishing ? 'Finishing...' : 'Finish workout'}
          </button>
          {done < total && (
            <p className="mt-2 text-xs text-neutral-500">{total - done} sets are not marked done yet; you can still finish.</p>
          )}
        </Card>
      ) : (
        <SuccessAlert>Nice work — this workout is saved. See your numbers on the History page.</SuccessAlert>
      )}
    </section>
  )
}

export default function AthleteToday() {
  const { data, loading, error, reload } = useApi(getToday)

  return (
    <main className={pageCls}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={h1Cls}>Today</h1>
        <div className="flex gap-2">
          <Link to="/schedule" className={secondaryBtn}>Schedule</Link>
          <Link to="/athlete/history" className={secondaryBtn}>History &amp; PRs</Link>
        </div>
      </div>

      {loading && <Spinner label="Loading today's workout..." />}
      <ErrorAlert onRetry={reload}>{error}</ErrorAlert>

      {data && data.sessions.length === 0 && (
        <EmptyState title="No workout scheduled today"
                    action={<Link to="/schedule" className={primaryBtn}>View upcoming schedule</Link>}>
          Rest up — or ask your coach to assign you a program.
        </EmptyState>
      )}
      {data?.sessions.map((s) => <SessionCard key={`${s.assignment_id}-${s.workout.id}`} session={s} />)}
    </main>
  )
}
