import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth.js'
import { useApi } from '../hooks/useApi.js'
import {
  assignToAthlete, assignToGroup, errorMessage, getAthletes, getGroups,
  getPrograms, getSchedule,
} from '../services/trainingService.js'
import { Badge, Card, EmptyState, ErrorAlert, Modal, PageHeader, Spinner } from '../components/ui/index.jsx'
import {
  fmtDate, inputCls, iso, labelCls, pageCls, primaryBtn, secondaryBtn,
} from '../components/ui/styles.js'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const STATUS = {
  completed: { tone: 'green', label: 'Completed', chip: 'bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-300' },
  missed: { tone: 'red', label: 'Missed', chip: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' },
  scheduled: { tone: 'purple', label: 'Scheduled', chip: 'bg-purple-100 text-purple-900 dark:bg-purple-950 dark:text-purple-300' },
}

const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const startOfWeek = (d) => addDays(d, -d.getDay())

function rangeFor(view, anchor) {
  if (view === 'week') { const s = startOfWeek(anchor); return [s, addDays(s, 6)] }
  const s = startOfWeek(new Date(anchor.getFullYear(), anchor.getMonth(), 1))
  return [s, addDays(s, 41)]
}

function AssignModal({ date, onClose, onDone }) {
  const { data, loading, error } = useApi(async () => {
    const [programs, athletes, groups] = await Promise.all([getPrograms(), getAthletes(), getGroups()])
    return { programs, athletes: athletes.athletes, groups }
  })
  const [form, setForm] = useState({ program: '', target: 'athlete', who: '', end: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    if (!form.program || !form.who) { setErr('Choose a program and who it is for.'); return }
    if (form.end && form.end < date) { setErr('End date cannot be before the start date.'); return }
    setBusy(true); setErr('')
    try {
      const base = { program: Number(form.program), start_date: date, end_date: form.end || null }
      if (form.target === 'athlete') {
        await assignToAthlete({ ...base, athlete: Number(form.who) })
        onDone('Program assigned.')
      } else {
        const result = await assignToGroup({ ...base, group: Number(form.who) })
        onDone(`Assigned to ${result.created} athlete(s); ${result.skipped} already assigned.`)
      }
    } catch (x) { setErr(errorMessage(x)) } finally { setBusy(false) }
  }
  return (
    <Modal title={`Assign a program from ${fmtDate(date)}`} onClose={onClose}>
      {loading && <Spinner />}
      <ErrorAlert>{error}</ErrorAlert>
      {data && (data.programs.length === 0 ? <p className="text-sm text-neutral-600 dark:text-neutral-300">Create a program in the Program Builder first.</p> : (
        <form onSubmit={submit} className="space-y-3">
          <div><label htmlFor="sa-p" className={labelCls}>Program</label>
            <select id="sa-p" className={inputCls} value={form.program} onChange={(e) => setForm({ ...form, program: e.target.value })}>
              <option value="">Choose…</option>{data.programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label htmlFor="sa-t" className={labelCls}>For</label>
              <select id="sa-t" className={inputCls} value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value, who: '' })}>
                <option value="athlete">Athlete</option><option value="group">Group</option></select></div>
            <div><label htmlFor="sa-w" className={labelCls}>{form.target === 'athlete' ? 'Athlete' : 'Group'}</label>
              <select id="sa-w" className={inputCls} value={form.who} onChange={(e) => setForm({ ...form, who: e.target.value })}>
                <option value="">Choose…</option>
                {(form.target === 'athlete' ? data.athletes : data.groups).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
          </div>
          <div><label htmlFor="sa-end" className={labelCls}>End date (optional)</label>
            <input id="sa-end" type="date" min={date} className={inputCls} value={form.end}
                   disabled={busy} onChange={(e) => setForm({ ...form, end: e.target.value })} /></div>
          <p className="text-xs text-neutral-500">Day 1 of the program lands on this date; later days follow their day numbers.</p>
          <ErrorAlert>{err}</ErrorAlert>
          <div className="flex justify-end gap-2">
            <button type="button" className={secondaryBtn} onClick={onClose}>Cancel</button>
            <button type="submit" className={primaryBtn} disabled={busy || !form.program || !form.who}>{busy ? 'Assigning...' : 'Assign'}</button>
          </div>
        </form>))}
    </Modal>
  )
}

export default function Schedule() {
  const { role } = useAuth()
  const isCoach = role === 'coach'
  const today = useMemo(() => new Date(), [])
  const [view, setView] = useState('month')
  const [anchor, setAnchor] = useState(today)
  const [selected, setSelected] = useState(iso(today))
  const [athlete, setAthlete] = useState('')
  const [group, setGroup] = useState('')
  const [assigning, setAssigning] = useState(false)
  const [notice, setNotice] = useState('')

  const [start, end] = rangeFor(view, anchor)
  const startIso = iso(start), endIso = iso(end)

  const { data, loading, error, reload } = useApi(
    () => getSchedule({ start: startIso, end: endIso, athlete, group }),
    `${role}|${startIso}|${endIso}|${athlete}|${group}`,
    { clearOnChange: true },
  )

  const { data: filters, error: filterError, reload: reloadFilters } = useApi(async () => {
    if (!isCoach) return { athletes: [], groups: [] }
    const [a, g] = await Promise.all([getAthletes(), getGroups()])
    return { athletes: a.athletes, groups: g }
  }, String(isCoach), { clearOnChange: true })

  const byDate = useMemo(() => {
    const m = {}
    ;(data?.events || []).forEach((e) => { (m[e.date] ||= []).push(e) })
    return m
  }, [data])

  const cells = []
  for (let d = start; d <= end; d = addDays(d, 1)) cells.push(d)
  const month = anchor.getMonth()
  const step = (n) => {
    const next = view === 'week' ? addDays(anchor, 7 * n) : new Date(anchor.getFullYear(), anchor.getMonth() + n, 1)
    setAnchor(next)
    setSelected(iso(next))
    setNotice('')
  }
  const goToday = () => { setAnchor(today); setSelected(iso(today)); setNotice('') }
  const title = view === 'week'
    ? `${fmtDate(startIso, { month: 'short', day: 'numeric' })} – ${fmtDate(endIso, { month: 'short', day: 'numeric', year: 'numeric' })}`
    : anchor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const dayEvents = byDate[selected] || []
  const anyEvents = (data?.events || []).length > 0

  return (
    <main className={pageCls}>
      <PageHeader title="Schedule" subtitle={isCoach ? "See what's coming up for your athletes and groups." : 'Your upcoming and past training sessions.'}>
        <div className="flex gap-2" role="group" aria-label="Calendar view">
          {['month', 'week'].map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => { setView(v); setSelected(iso(anchor)); setNotice('') }}
                    className={view === v ? primaryBtn : secondaryBtn}>{v === 'month' ? 'Month' : 'Week'}</button>))}
        </div>
      </PageHeader>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" className={secondaryBtn} aria-label="Previous" onClick={() => step(-1)}>‹</button>
        <button type="button" className={secondaryBtn} onClick={goToday}>Today</button>
        <button type="button" className={secondaryBtn} aria-label="Next" onClick={() => step(1)}>›</button>
        <h2 className="ml-2 text-lg font-semibold text-purple-900 dark:text-white" aria-live="polite">{title}</h2>
        {isCoach && (
          <div className="ml-auto flex flex-wrap gap-2">
            <select aria-label="Filter by athlete" className={inputCls + ' !w-auto'} value={athlete} onChange={(e) => { setAthlete(e.target.value); setGroup('') }}>
              <option value="">All athletes</option>{filters?.athletes.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            <select aria-label="Filter by group" className={inputCls + ' !w-auto'} value={group} onChange={(e) => { setGroup(e.target.value); setAthlete('') }}>
              <option value="">All groups</option>{filters?.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
          </div>)}
      </div>

      <div className="mt-3 flex flex-wrap gap-3 text-xs text-neutral-600 dark:text-neutral-300" aria-label="Legend">
        {Object.values(STATUS).map((s) => <span key={s.label} className="flex items-center gap-1"><span className={`inline-block h-3 w-3 rounded ${s.chip}`} />{s.label}</span>)}
      </div>

      {isCoach && <ErrorAlert onRetry={reloadFilters}>{filterError}</ErrorAlert>}
      {notice && <p role="status" className="mt-3 text-sm text-green-700 dark:text-green-300">{notice}</p>}
      {loading && !data && <Spinner label="Loading schedule..." />}
      <ErrorAlert onRetry={reload}>{error}</ErrorAlert>

      {data && (
        <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_20rem]">
          <div>
            <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-neutral-200 bg-neutral-200 dark:border-neutral-800 dark:bg-neutral-800">
              {DAYS.map((d) => <div key={d} className="bg-neutral-50 py-1.5 text-center text-xs font-medium text-neutral-500 dark:bg-neutral-900">{d}</div>)}
              {cells.map((d) => {
                const key = iso(d); const evs = byDate[key] || []
                const isSel = key === selected
                return (
                  <button key={key} type="button" onClick={() => setSelected(key)} aria-pressed={isSel}
                          aria-label={`${fmtDate(key, { weekday: 'long', month: 'long', day: 'numeric' })}, ${evs.length} workouts`}
                          className={`flex flex-col items-stretch bg-white p-1 text-left align-top dark:bg-neutral-950 ${view === 'week' ? 'min-h-40' : 'min-h-16 sm:min-h-24'} ${view === 'month' && d.getMonth() !== month ? 'opacity-40' : ''} ${isSel ? 'ring-2 ring-inset ring-purple-700 dark:ring-purple-400' : ''}`}>
                    <span className={`text-xs font-semibold ${key === iso(today) ? 'flex h-5 w-5 items-center justify-center rounded-full bg-purple-700 text-white dark:bg-purple-500 dark:text-neutral-950' : 'text-neutral-700 dark:text-neutral-300'}`}>{d.getDate()}</span>
                    <span className="mt-1 hidden flex-col gap-0.5 sm:flex">
                      {evs.slice(0, view === 'week' ? 8 : 2).map((e) => (
                        <span key={`${e.assignment_id}-${e.workout_id}`} className={`truncate rounded px-1 text-[11px] ${STATUS[e.status].chip}`}>
                          {isCoach ? `${e.athlete}: ` : ''}{e.workout}</span>))}
                      {evs.length > (view === 'week' ? 8 : 2) && <span className="text-[11px] text-neutral-500">+{evs.length - (view === 'week' ? 8 : 2)} more</span>}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-0.5 sm:hidden">
                      {evs.slice(0, 4).map((e) => <span key={`${e.assignment_id}-${e.workout_id}`} className={`h-1.5 w-1.5 rounded-full ${STATUS[e.status].chip}`} />)}
                    </span>
                  </button>)
              })}
            </div>
            {!anyEvents && <EmptyState title="Nothing scheduled in this range">{isCoach ? 'Assign a program to see workouts here.' : 'Your coach has not scheduled workouts for these dates.'}</EmptyState>}
          </div>

          <aside aria-label="Selected day">
            <Card>
              <h2 className="font-semibold text-purple-900 dark:text-white">{fmtDate(selected, { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
              {dayEvents.length === 0 ? <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">No workouts on this day.</p> : (
                <ul className="mt-3 space-y-3">
                  {dayEvents.map((e) => (
                    <li key={`${e.assignment_id}-${e.workout_id}`} className="text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-neutral-900 dark:text-white">{e.workout}</span>
                        <Badge tone={STATUS[e.status].tone}>{STATUS[e.status].label}</Badge>
                      </div>
                      <p className="text-neutral-600 dark:text-neutral-300">{e.program}{isCoach ? ` · ${e.athlete}` : ''}</p>
                    </li>))}
                </ul>)}
              {isCoach && <button type="button" className={`mt-4 ${secondaryBtn}`} onClick={() => setAssigning(true)}>Assign a program from this date</button>}
              {!isCoach && selected === iso(today) && dayEvents.length > 0 && (
                <Link to="/athlete/today" className={`mt-4 inline-block ${primaryBtn}`}>Open today's workout</Link>)}
            </Card>
          </aside>
        </div>
      )}
      {assigning && <AssignModal date={selected} onClose={() => setAssigning(false)} onDone={(message) => { setAssigning(false); setNotice(message); reload() }} />}
    </main>
  )
}

