import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApi } from '../hooks/useApi.js'
import {
  assignToAthlete, assignToGroup, deleteAssignment, deleteProgram, errorMessage,
  getAssignments, getAthletes, getExercises, getGroups, getPrograms, saveProgram,
  updateAssignment,
} from '../services/trainingService.js'
import {
  Badge, Card, ConfirmDialog, EmptyState, ErrorAlert, Spinner, SuccessAlert,
} from '../components/ui/index.jsx'
import {
  fmtDate, h1Cls, inputCls, iso, labelCls, linkBtn, pageCls, primaryBtn, secondaryBtn,
} from '../components/ui/styles.js'

const load = async () => {
  const [programs, exercises, athletes, groups, assignments] = await Promise.all([
    getPrograms(), getExercises(), getAthletes(), getGroups(), getAssignments(),
  ])
  return { programs, exercises, athletes: athletes.athletes, groups, assignments }
}

let uid = 0
const nextKey = () => `k${++uid}`
const blankExercise = (exercise = '') => ({ key: nextKey(), exercise, sets: '3', reps: '10', target_weight: '', rest_seconds: '60', notes: '' })
const blankDay = (n) => ({ key: nextKey(), day_number: n, name: `Day ${n}`, description: '', exercises: [] })
const blankProgram = () => ({ name: '', description: '', days: [blankDay(1)] })

function toDraft(p) {
  return {
    id: p.id, name: p.name, description: p.description,
    days: p.days.map((d) => ({
      key: nextKey(), id: d.id, day_number: d.day_number, name: d.name, description: d.description,
      exercises: d.exercises.map((e) => ({
        key: nextKey(), id: e.id, exercise: e.exercise.id, sets: String(e.sets), reps: String(e.reps),
        target_weight: e.target_weight ?? '', rest_seconds: e.rest_seconds ?? '', notes: e.notes,
      })),
    })),
  }
}

function toPayload(d) {
  const num = (v) => (v === '' || v == null ? null : Number(v))
  return {
    id: d.id, name: d.name.trim(), description: d.description,
    days: d.days.map((day) => ({
      id: day.id, day_number: Number(day.day_number), name: day.name.trim(), description: day.description,
      exercises: day.exercises.map((e) => ({
        id: e.id, exercise: Number(e.exercise), sets: Number(e.sets), reps: Number(e.reps),
        target_weight: num(e.target_weight), rest_seconds: num(e.rest_seconds), notes: e.notes,
      })),
    })),
  }
}

// Client-side validation mirroring the backend rules.
function validate(d) {
  if (!d.name.trim()) return 'Give the program a name.'
  const nums = new Set()
  for (const day of d.days) {
    if (!day.name.trim()) return 'Every workout day needs a name.'
    const n = Number(day.day_number)
    if (!Number.isInteger(n) || n < 1) return `${day.name}: day number must be 1 or more.`
    if (nums.has(n)) return `Day number ${n} is used twice.`
    nums.add(n)
    for (const e of day.exercises) {
      if (!e.exercise) return `${day.name}: choose an exercise for every row.`
      if (!(Number(e.sets) >= 1) || !(Number(e.reps) >= 1)) return `${day.name}: sets and reps must be 1 or more.`
      if (e.target_weight !== '' && Number(e.target_weight) < 0) return `${day.name}: weight cannot be negative.`
      if (e.rest_seconds !== '' && Number(e.rest_seconds) < 0) return `${day.name}: rest cannot be negative.`
    }
  }
  return ''
}

function ExerciseRow({ e, index, count, exercises, onChange, onMove, onRemove }) {
  const set = (k) => (ev) => onChange({ ...e, [k]: ev.target.value })
  return (
    <li className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold text-neutral-500">{index + 1}.</span>
        <select aria-label="Exercise" className={inputCls} value={e.exercise} onChange={set('exercise')}>
          <option value="">Choose exercise…</option>
          {exercises.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <button type="button" className={secondaryBtn} aria-label="Move up" disabled={index === 0} onClick={() => onMove(-1)}>↑</button>
        <button type="button" className={secondaryBtn} aria-label="Move down" disabled={index === count - 1} onClick={() => onMove(1)}>↓</button>
        <button type="button" className="px-2 text-sm font-medium text-red-600" aria-label="Remove exercise" onClick={onRemove}>Remove</button>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[['sets', 'Sets'], ['reps', 'Reps'], ['target_weight', 'Weight (kg)'], ['rest_seconds', 'Rest (s)']].map(([k, label]) => (
          <div key={k}><label className="text-xs text-neutral-500">{label}
            <input type="number" min="0" step={k === 'target_weight' ? '0.5' : '1'} className={`${inputCls} mt-0.5`} value={e[k]} onChange={set(k)} /></label></div>))}
      </div>
      <input aria-label="Exercise notes" placeholder="Notes / instructions (optional)" className={`${inputCls} mt-2`} value={e.notes} onChange={set('notes')} />
    </li>
  )
}

function Editor({ draft, setDraft, exercises, dirty, onSave, saving, onCancel }) {
  const [active, setActive] = useState(0)
  const day = draft.days[Math.min(active, draft.days.length - 1)]
  const di = draft.days.indexOf(day)

  const patchDay = (patch) => setDraft((d) => ({ ...d, days: d.days.map((x, i) => (i === di ? { ...x, ...patch } : x)) }))
  const setEx = (i, v) => patchDay({ exercises: day.exercises.map((x, j) => (j === i ? v : x)) })
  const moveEx = (i, dir) => {
    const arr = [...day.exercises]; const [item] = arr.splice(i, 1); arr.splice(i + dir, 0, item)
    patchDay({ exercises: arr })
  }
  const addDay = (copy) => {
    const n = Math.max(0, ...draft.days.map((x) => Number(x.day_number) || 0)) + 1
    const nd = copy ? { ...blankDay(n), name: `${day.name} (copy)`, description: day.description,
      exercises: day.exercises.map((e) => ({ ...e, key: nextKey(), id: undefined })) } : blankDay(n)
    setDraft((d) => ({ ...d, days: [...d.days, nd] })); setActive(draft.days.length)
  }
  const removeDay = () => {
    if (draft.days.length === 1) return
    setDraft((d) => ({ ...d, days: d.days.filter((_, i) => i !== di) })); setActive(0)
  }

  return (
    <Card>
      <div className="grid gap-3">
        <div><label htmlFor="p-name" className={labelCls}>Program name</label>
          <input id="p-name" className={inputCls} value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} /></div>
        <div><label htmlFor="p-desc" className={labelCls}>Description</label>
          <textarea id="p-desc" rows={2} className={inputCls} value={draft.description} onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} /></div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2" role="tablist" aria-label="Workout days">
        {draft.days.map((d, i) => (
          <button key={d.key} type="button" role="tab" aria-selected={i === di} onClick={() => setActive(i)}
                  className={`rounded px-3 py-1.5 text-sm font-medium ${i === di ? 'bg-purple-700 text-white dark:bg-purple-500 dark:text-neutral-950' : 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'}`}>
            {d.name || `Day ${d.day_number}`}
          </button>))}
        <button type="button" className={linkBtn} onClick={() => addDay(false)}>+ Add day</button>
      </div>

      <div className="mt-4 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
        <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
          <div><label htmlFor="d-name" className={labelCls}>Day name</label>
            <input id="d-name" className={inputCls} value={day.name} onChange={(e) => patchDay({ name: e.target.value })} /></div>
          <div><label htmlFor="d-num" className={labelCls}>Day number</label>
            <input id="d-num" type="number" min="1" className={inputCls} value={day.day_number} onChange={(e) => patchDay({ day_number: e.target.value })} /></div>
        </div>
        <p className="mt-1 text-xs text-neutral-500">Day number is the offset from the assignment start date (day 1 = start date).</p>
        <input aria-label="Day description" placeholder="Day description (optional)" className={`${inputCls} mt-2`} value={day.description} onChange={(e) => patchDay({ description: e.target.value })} />

        <h3 className="mt-4 font-semibold text-purple-900 dark:text-purple-300">Exercises</h3>
        {day.exercises.length === 0 && <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">No exercises yet.</p>}
        <ul className="mt-2 space-y-3">
          {day.exercises.map((e, i) => (
            <ExerciseRow key={e.key} e={e} index={i} count={day.exercises.length} exercises={exercises}
              onChange={(v) => setEx(i, v)} onMove={(dir) => moveEx(i, dir)}
              onRemove={() => patchDay({ exercises: day.exercises.filter((_, j) => j !== i) })} />))}
        </ul>
        {exercises.length === 0 ? (
          <p className="mt-3 text-sm text-neutral-600 dark:text-neutral-300">Your exercise library is empty. <Link className={linkBtn} to="/exercises">Add exercises first</Link>.</p>
        ) : (
          <button type="button" className={`mt-3 ${secondaryBtn}`} onClick={() => patchDay({ exercises: [...day.exercises, blankExercise()] })}>+ Add exercise</button>)}
        <div className="mt-4 flex flex-wrap gap-4 border-t border-neutral-200 pt-3 dark:border-neutral-800">
          <button type="button" className={linkBtn} onClick={() => addDay(true)}>Duplicate day</button>
          <button type="button" className="text-sm font-medium text-red-600 disabled:opacity-40" disabled={draft.days.length === 1} onClick={removeDay}>Remove day</button>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
        {dirty && <Badge tone="amber">Unsaved changes</Badge>}
        <button type="button" className={secondaryBtn} onClick={onCancel}>Close</button>
        <button type="button" className={primaryBtn} disabled={saving} onClick={onSave}>{saving ? 'Saving...' : 'Save program'}</button>
      </div>
    </Card>
  )
}

function AssignPanel({ program, data, onChanged }) {
  const [target, setTarget] = useState('athlete')
  const [who, setWho] = useState('')
  const [start, setStart] = useState(iso(new Date()))
  const [end, setEnd] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [removing, setRemoving] = useState(null)
  const [editing, setEditing] = useState(null)
  const mine = data.assignments.filter((a) => a.program === program.id)

  async function submit(e) {
    e.preventDefault(); setError(''); setMsg('')
    if (!who) { setError(`Choose ${target === 'athlete' ? 'an athlete' : 'a group'}.`); return }
    if (!start) { setError('Choose a start date.'); return }
    if (end && end < start) { setError('End date cannot be before the start date.'); return }
    setBusy(true)
    try {
      const base = { program: program.id, start_date: start, end_date: end || null }
      if (target === 'athlete') await assignToAthlete({ ...base, athlete: Number(who) })
      else {
        const r = await assignToGroup({ ...base, group: Number(who) })
        setMsg(`Assigned to ${r.created} athlete(s)${r.skipped ? `, ${r.skipped} already assigned` : ''}.`)
      }
      if (target === 'athlete') setMsg('Program assigned.')
      onChanged()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  async function remove() {
    setBusy(true)
    try { await deleteAssignment(removing.id); setRemoving(null); setMsg('Assignment removed.'); onChanged() }
    catch (err) { setError(errorMessage(err)); setRemoving(null) } finally { setBusy(false) }
  }
  async function saveDates() {
    if (editing.end_date && editing.end_date < editing.start_date) { setError('End date cannot be before the start date.'); return }
    setBusy(true); setError('')
    try { await updateAssignment(editing.id, { start_date: editing.start_date, end_date: editing.end_date || null }); setEditing(null); setMsg('Assignment updated.'); onChanged() }
    catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <Card className="mt-6">
      <h2 className="text-xl font-bold text-purple-900 dark:text-white">Assign “{program.name}”</h2>
      <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-5">
        <div><label htmlFor="as-t" className={labelCls}>Assign to</label>
          <select id="as-t" className={inputCls} value={target} onChange={(e) => { setTarget(e.target.value); setWho('') }}>
            <option value="athlete">Athlete</option><option value="group">Group</option></select></div>
        <div><label htmlFor="as-w" className={labelCls}>{target === 'athlete' ? 'Athlete' : 'Group'}</label>
          <select id="as-w" className={inputCls} value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Choose…</option>
            {(target === 'athlete' ? data.athletes : data.groups).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
        <div><label htmlFor="as-s" className={labelCls}>Start</label>
          <input id="as-s" type="date" className={inputCls} value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div><label htmlFor="as-e" className={labelCls}>End (optional)</label>
          <input id="as-e" type="date" className={inputCls} value={end} min={start} onChange={(e) => setEnd(e.target.value)} /></div>
        <div className="flex items-end"><button type="submit" className={primaryBtn} disabled={busy}>Assign</button></div>
      </form>
      <ErrorAlert>{error}</ErrorAlert>
      <SuccessAlert>{msg}</SuccessAlert>

      <h3 className="mt-5 font-semibold text-neutral-900 dark:text-white">Current assignments</h3>
      {mine.length === 0 ? <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">Not assigned to anyone yet.</p> : (
        <ul className="mt-2 divide-y divide-neutral-200 dark:divide-neutral-800">
          {mine.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm text-neutral-700 dark:text-neutral-300">
              {editing?.id === a.id ? (
                <>
                  <span className="font-medium">{a.athlete_name}</span>
                  <span className="flex flex-wrap items-center gap-2">
                    <input type="date" aria-label="Start date" className={inputCls} value={editing.start_date} onChange={(e) => setEditing({ ...editing, start_date: e.target.value })} />
                    <input type="date" aria-label="End date" className={inputCls} value={editing.end_date || ''} onChange={(e) => setEditing({ ...editing, end_date: e.target.value })} />
                    <button type="button" className={primaryBtn} disabled={busy} onClick={saveDates}>Save</button>
                    <button type="button" className={secondaryBtn} onClick={() => setEditing(null)}>Cancel</button>
                  </span>
                </>
              ) : (
                <>
                  <span><span className="font-medium">{a.athlete_name}</span> · {fmtDate(a.start_date)}{a.end_date ? ` → ${fmtDate(a.end_date)}` : ''}</span>
                  <span className="flex gap-3">
                    <button type="button" className={linkBtn} onClick={() => setEditing({ id: a.id, start_date: a.start_date, end_date: a.end_date })}>Edit dates</button>
                    <button type="button" className="text-sm font-medium text-red-600" onClick={() => setRemoving(a)}>Remove</button>
                  </span>
                </>)}
            </li>))}
        </ul>)}
      {removing && <ConfirmDialog title="Remove assignment?" confirmLabel="Remove" busy={busy} onCancel={() => setRemoving(null)} onConfirm={remove}
        message={`${removing.athlete_name} will no longer see “${removing.program_name}” on their schedule.`} />}
    </Card>
  )
}

export default function ProgramBuilder() {
  const { data, loading, error, reload } = useApi(load)
  const [draft, setDraft] = useState(null)
  const [baseline, setBaseline] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [notice, setNotice] = useState('')
  const [deleting, setDeleting] = useState(null)

  const dirty = draft != null && JSON.stringify(toPayload(draft)) !== baseline

  // Warn before leaving the page with unsaved changes.
  useEffect(() => {
    if (!dirty) return undefined
    const h = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  function open(d) {
    if (dirty && !window.confirm('Discard unsaved changes to the current program?')) return
    setDraft(d); setBaseline(JSON.stringify(toPayload(d))); setSaveError(''); setNotice('')
  }

  async function save() {
    const problem = validate(draft)
    if (problem) { setSaveError(problem); return }
    setSaving(true); setSaveError(''); setNotice('')
    try {
      const saved = await saveProgram(toPayload(draft))
      const d = toDraft(saved)
      setDraft(d); setBaseline(JSON.stringify(toPayload(d)))
      setNotice('Program saved.'); reload()
    } catch (e) { setSaveError(errorMessage(e, 'Could not save the program.')) } finally { setSaving(false) }
  }

  async function remove() {
    setSaving(true)
    try {
      await deleteProgram(deleting.id)
      if (draft?.id === deleting.id) { setDraft(null); setBaseline('') }
      setDeleting(null); setNotice('Program deleted.'); reload()
    } catch (e) { setSaveError(errorMessage(e)); setDeleting(null) } finally { setSaving(false) }
  }

  return (
    <main className={pageCls}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={h1Cls}>Program Builder</h1>
        <div className="flex gap-2">
          <Link to="/coach/athletes" className={secondaryBtn}>Athletes</Link>
          <button type="button" className={primaryBtn} onClick={() => open(blankProgram())}>New program</button>
        </div>
      </div>

      {loading && !data && <Spinner label="Loading programs..." />}
      <ErrorAlert onRetry={reload}>{error}</ErrorAlert>
      <ErrorAlert>{saveError}</ErrorAlert>
      <SuccessAlert>{notice}</SuccessAlert>

      {data && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[18rem_1fr]">
          <aside aria-label="Your programs">
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-neutral-500">Your programs</h2>
            {data.programs.length === 0 ? <p className="text-sm text-neutral-600 dark:text-neutral-300">No programs yet.</p> : (
              <ul className="space-y-2">
                {data.programs.map((p) => (
                  <li key={p.id}><Card className={`!p-3 ${draft?.id === p.id ? 'border-purple-700 dark:border-purple-400' : ''}`}>
                    <p className="font-semibold text-purple-900 dark:text-purple-300">{p.name}</p>
                    <p className="text-xs text-neutral-600 dark:text-neutral-300">{p.days.length} day(s) · {data.assignments.filter((a) => a.program === p.id).length} assignment(s)</p>
                    <div className="mt-2 flex gap-3">
                      <button type="button" className={linkBtn} onClick={() => open(toDraft(p))}>Edit / assign</button>
                      <button type="button" className="text-sm font-medium text-red-600" onClick={() => setDeleting(p)}>Delete</button>
                    </div>
                  </Card></li>))}
              </ul>)}
          </aside>

          <section>
            {draft ? (
              <>
                <Editor draft={draft} setDraft={setDraft} exercises={data.exercises} dirty={dirty} saving={saving}
                        onSave={save} onCancel={() => { if (!dirty || window.confirm('Discard unsaved changes?')) { setDraft(null); setBaseline('') } }} />
                {draft.id
                  ? <AssignPanel program={draft} data={data} onChanged={reload} />
                  : <p className="mt-4 text-sm text-neutral-600 dark:text-neutral-300">Save the program to assign it to athletes or groups.</p>}
              </>
            ) : (
              <EmptyState title="Build a training program"
                          action={<button type="button" className={primaryBtn} onClick={() => open(blankProgram())}>Create your first program</button>}>
                Program → workout days → exercises → sets. Select a program on the left to edit it, or start a new one.
              </EmptyState>)}
          </section>
        </div>
      )}
      {deleting && <ConfirmDialog title="Delete program?" busy={saving} onCancel={() => setDeleting(null)} onConfirm={remove}
        message={`“${deleting.name}” and all of its assignments will be permanently deleted.`} />}
    </main>
  )
}
