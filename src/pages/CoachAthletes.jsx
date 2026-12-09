import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApi } from '../hooks/useApi.js'
import {
  addAthlete, createGroup, deleteGroup, ensureOrganization, errorMessage,
  getAthlete, getAthletes, getCoachContext, getGroups, getMemberships, removeMembership, updateGroup,
} from '../services/trainingService.js'
import {
  Badge, Card, ConfirmDialog, EmptyState, ErrorAlert, Modal, PageHeader, Spinner, SuccessAlert,
} from '../components/ui/index.jsx'
import {
  fmtDate, inputCls, labelCls, linkBtn, pageCls, primaryBtn, secondaryBtn,
} from '../components/ui/styles.js'

async function loadAll() {
  const [ctx, athletes, groups, memberships] = await Promise.all([
    getCoachContext(), getAthletes(), getGroups(), getMemberships(),
  ])
  return { orgs: ctx.organizations, ...athletes, groups, memberships }
}

function Stat({ label, value }) {
  return (
    <Card className="border-l-4 !border-l-purple-700 dark:!border-l-purple-400">
      <p className="text-sm font-medium text-neutral-600 dark:text-neutral-300">{label}</p>
      <p className="mt-1 text-3xl font-extrabold tracking-tight text-purple-900 dark:text-white">{value}</p>
    </Card>
  )
}

function AthleteModal({ id, onClose }) {
  const { data, loading, error } = useApi(() => getAthlete(id), String(id))
  return (
    <Modal title={data?.name || 'Athlete'} onClose={onClose}>
      {loading && <Spinner />}
      <ErrorAlert>{error}</ErrorAlert>
      {data && (
        <div className="space-y-4 text-sm text-neutral-700 dark:text-neutral-300">
          <p>{data.email || 'No email on file'}</p>
          <div className="flex flex-wrap gap-2">
            {data.groups.length ? data.groups.map((g) => <Badge key={g.id} tone="purple">{g.name}</Badge>) : <Badge>No group</Badge>}
          </div>
          <div>
            <h3 className="font-semibold text-neutral-900 dark:text-white">Program assignments</h3>
            {data.assignments.length === 0 ? <p>None yet.</p> : (
              <ul className="mt-1 space-y-1">{data.assignments.map((a) => (
                <li key={a.id}>{a.program} · from {fmtDate(a.start_date)}{a.end_date ? ` to ${fmtDate(a.end_date)}` : ''}</li>))}</ul>)}
          </div>
          <div>
            <h3 className="font-semibold text-neutral-900 dark:text-white">Recent workouts</h3>
            {data.recent_logs.length === 0 ? <p>No workouts logged.</p> : (
              <ul className="mt-1 space-y-1">{data.recent_logs.map((l) => (
                <li key={l.id}>{fmtDate(l.date)} · {l.workout} · {l.completed ? 'completed' : 'incomplete'}</li>))}</ul>)}
          </div>
          <div>
            <h3 className="font-semibold text-neutral-900 dark:text-white">Recent PRs</h3>
            {data.recent_records.length === 0 ? <p>No PRs yet.</p> : (
              <ul className="mt-1 space-y-1">{data.recent_records.map((p, i) => (
                <li key={i}>{p.exercise}: {p.weight} lb × {p.reps} ({fmtDate(p.date)})</li>))}</ul>)}
          </div>
        </div>
      )}
    </Modal>
  )
}

function GroupFormModal({ group, orgs, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: group?.name || '', sport: group?.sport || '',
    gender_category: group?.gender_category || '', organization: group?.organization || orgs[0]?.id,
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    if (!form.name.trim()) { setError('Group name is required.'); return }
    setBusy(true); setError('')
    try {
      const body = { ...form, name: form.name.trim(), organization: Number(form.organization) }
      if (group) { delete body.organization; await updateGroup(group.id, body) } else await createGroup(body)
      onSaved(group ? 'Group updated.' : 'Group created.')
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  return (
    <Modal title={group ? 'Edit group' : 'Create group'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div><label htmlFor="g-name" className={labelCls}>Name</label>
          <input id="g-name" className={inputCls} value={form.name} onChange={set('name')} required /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="g-sport" className={labelCls}>Sport</label>
            <input id="g-sport" className={inputCls} value={form.sport} onChange={set('sport')} /></div>
          <div><label htmlFor="g-cat" className={labelCls}>Category</label>
            <input id="g-cat" className={inputCls} value={form.gender_category} onChange={set('gender_category')} /></div>
        </div>
        {!group && orgs.length > 1 && (
          <div><label htmlFor="g-org" className={labelCls}>Organization</label>
            <select id="g-org" className={inputCls} value={form.organization} onChange={set('organization')}>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></div>
        )}
        <ErrorAlert>{error}</ErrorAlert>
        <div className="flex justify-end gap-2">
          <button type="button" className={secondaryBtn} onClick={onClose}>Cancel</button>
          <button type="submit" className={primaryBtn} disabled={busy}>{busy ? 'Saving...' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  )
}

function MembersModal({ group, athletes, onClose, onSaved }) {
  const [ids, setIds] = useState(group.members)
  const [removing, setRemoving] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(next, msg) {
    setBusy(true); setError('')
    try { await updateGroup(group.id, { members: next }); setIds(next); onSaved(msg, true) }
    catch (err) { setError(errorMessage(err)) } finally { setBusy(false); setRemoving(null) }
  }
  const toggle = (id) => {
    if (ids.includes(id)) setRemoving(id)
    else save([...ids, id], 'Athlete added to group.')
  }
  return (
    <Modal title={`${group.name} — members`} onClose={onClose}>
      <ErrorAlert>{error}</ErrorAlert>
      {athletes.length === 0 ? <p className="text-sm text-neutral-600 dark:text-neutral-300">Add athletes to your team first.</p> : (
        <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {athletes.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2 py-2">
              <label className="flex items-center gap-2 text-sm text-neutral-800 dark:text-neutral-200">
                <input type="checkbox" checked={ids.includes(a.id)} disabled={busy} onChange={() => toggle(a.id)} />
                {a.name}<span className="text-neutral-500">{a.email}</span>
              </label>
            </li>))}
        </ul>)}
      {removing != null && (
        <ConfirmDialog title="Remove from group?" confirmLabel="Remove" busy={busy}
          message={`${athletes.find((a) => a.id === removing)?.name} will be removed from ${group.name}. Their assigned programs are not affected.`}
          onCancel={() => setRemoving(null)}
          onConfirm={() => save(ids.filter((i) => i !== removing), 'Athlete removed from group.')} />
      )}
      <div className="mt-4 flex justify-end"><button type="button" className={secondaryBtn} onClick={onClose}>Done</button></div>
    </Modal>
  )
}

function AddAthleteModal({ orgs, onClose, onSaved }) {
  const [identifier, setIdentifier] = useState('')
  const [org, setOrg] = useState(orgs[0]?.id)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    if (!identifier.trim()) { setError('Enter an email or username.'); return }
    setBusy(true); setError('')
    try { await addAthlete(identifier.trim(), Number(org)); onSaved('Athlete added to your team.') }
    catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  return (
    <Modal title="Add athlete" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-neutral-600 dark:text-neutral-300">The athlete must already have a RepLab account.</p>
        <div><label htmlFor="a-id" className={labelCls}>Email or username</label>
          <input id="a-id" className={inputCls} value={identifier} onChange={(e) => setIdentifier(e.target.value)} /></div>
        {orgs.length > 1 && (
          <div><label htmlFor="a-org" className={labelCls}>Organization</label>
            <select id="a-org" className={inputCls} value={org} onChange={(e) => setOrg(e.target.value)}>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></div>)}
        <ErrorAlert>{error}</ErrorAlert>
        <div className="flex justify-end gap-2">
          <button type="button" className={secondaryBtn} onClick={onClose}>Cancel</button>
          <button type="submit" className={primaryBtn} disabled={busy}>{busy ? 'Adding...' : 'Add athlete'}</button>
        </div>
      </form>
    </Modal>
  )
}

export default function CoachAthletes() {
  const { data, loading, error, reload } = useApi(loadAll)
  const [search, setSearch] = useState('')
  const [groupFilter, setGroupFilter] = useState('')
  const [modal, setModal] = useState(null)
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)

  const done = (msg, keepOpen) => { setNotice(msg); if (!keepOpen) setModal(null); reload() }

  async function createTeam() {
    setBusy(true); setActionError('')
    try { await ensureOrganization(); done('Team created.') }
    catch (e) { setActionError(errorMessage(e)) } finally { setBusy(false) }
  }
  async function confirmDelete() {
    setBusy(true)
    try { await deleteGroup(modal.group.id); done('Group deleted.') }
    catch (e) { setActionError(errorMessage(e)); setModal(null) } finally { setBusy(false) }
  }
  async function confirmRemoveAthlete() {
    setBusy(true)
    try {
      const orgIds = new Set((data?.orgs || []).map((o) => o.id))
      const mine = (data?.memberships || []).filter(
        (m) => m.user === modal.athlete.id && orgIds.has(m.organization)
      )
      for (const m of mine) await removeMembership(m.id)
      done(`${modal.athlete.name} removed from the organization.`)
    } catch (e) { setActionError(errorMessage(e)); setModal(null) } finally { setBusy(false) }
  }

  const q = search.trim().toLowerCase()
  const athletes = (data?.athletes || []).filter((a) =>
    (!q || `${a.name} ${a.email} ${a.username}`.toLowerCase().includes(q)) &&
    (!groupFilter || a.groups.some((g) => String(g.id) === groupFilter)))
  const liveGroup = modal?.group && data?.groups.find((g) => g.id === modal.group.id)

  return (
    <main className={pageCls}>
      <PageHeader title="Athletes & Groups" subtitle="See who you coach, organise them into groups and keep track of recent activity.">
        <Link to="/coach/programs" className={secondaryBtn}>Programs</Link>
        <Link to="/schedule" className={secondaryBtn}>Schedule</Link>
        {data?.orgs.length > 0 && <button type="button" className={primaryBtn} onClick={() => setModal({ type: 'addAthlete' })}>Add athlete</button>}
      </PageHeader>

      {loading && !data && <Spinner label="Loading your athletes..." />}
      <ErrorAlert onRetry={reload}>{error}</ErrorAlert>
      <ErrorAlert>{actionError}</ErrorAlert>
      <SuccessAlert>{notice}</SuccessAlert>

      {data && data.orgs.length === 0 && (
        <EmptyState title="Set up your team"
          action={<button type="button" className={primaryBtn} disabled={busy} onClick={createTeam}>{busy ? 'Creating...' : 'Create my team'}</button>}>
          You need a team (organization) before you can add athletes or create groups.
        </EmptyState>
      )}

      {data && data.orgs.length > 0 && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Athletes" value={data.stats.total_athletes} />
            <Stat label="Groups" value={data.stats.total_groups} />
            <Stat label="Active programs" value={data.stats.active_programs} />
            <Stat label="Workouts (7 days)" value={data.stats.workouts_last_7_days} />
          </div>

          <section className="mt-10" aria-labelledby="groups-h">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="groups-h" className="text-xl font-bold text-purple-900 dark:text-white">Groups</h2>
              <button type="button" className={secondaryBtn} onClick={() => setModal({ type: 'group' })}>Create group</button>
            </div>
            {data.groups.length === 0 ? (
              <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">No groups yet. Groups let you assign one program to many athletes.</p>
            ) : (
              <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.groups.map((g) => (
                  <li key={g.id}><Card>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-purple-900 dark:text-purple-300">{g.name}</h3>
                      <Badge tone="purple">{g.members.length} {g.members.length === 1 ? 'athlete' : 'athletes'}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">{[g.sport, g.gender_category].filter(Boolean).join(' · ') || 'No details'}</p>
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
                      <button type="button" className={linkBtn} onClick={() => setGroupFilter(String(g.id))}>View athletes</button>
                      <button type="button" className={linkBtn} onClick={() => setModal({ type: 'members', group: g })}>Manage members</button>
                      <button type="button" className={linkBtn} onClick={() => setModal({ type: 'group', group: g })}>Edit</button>
                      <button type="button" className="text-sm font-medium text-red-600 hover:text-red-800" onClick={() => setModal({ type: 'delete', group: g })}>Delete</button>
                    </div>
                  </Card></li>))}
              </ul>)}
          </section>

          <section className="mt-10" aria-labelledby="ath-h">
            <h2 id="ath-h" className="text-xl font-bold text-purple-900 dark:text-white">Athletes</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <input className={inputCls} type="search" placeholder="Search name or email" aria-label="Search athletes" value={search} onChange={(e) => setSearch(e.target.value)} />
              <select className={inputCls} aria-label="Filter by group" value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}>
                <option value="">All athletes</option>
                {data.groups.map((g) => <option key={g.id} value={g.id}>Group: {g.name}</option>)}
              </select>
            </div>
            {athletes.length === 0 ? (
              <EmptyState title={data.athletes.length === 0 ? 'No athletes yet' : 'No athletes match'}>
                {data.athletes.length === 0 ? 'Use “Add athlete” to bring an athlete onto your team.' : 'Try a different search or group.'}
              </EmptyState>
            ) : (
              <div className="mt-4 overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
                <table className="w-full min-w-[40rem] text-left text-sm">
                  <thead className="bg-neutral-50 text-xs text-neutral-500 dark:bg-neutral-900">
                    <tr><th className="px-4 py-2 font-medium">Name</th><th className="font-medium">Email</th><th className="font-medium">Program</th><th className="font-medium">Groups</th><th className="font-medium">Last workout</th><th /></tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 text-neutral-700 dark:divide-neutral-800 dark:text-neutral-300">
                    {athletes.map((a) => (
                      <tr key={a.id}>
                        <td className="px-4 py-3 font-medium text-neutral-900 dark:text-white">{a.name}</td>
                        <td>{a.email || '—'}</td>
                        <td>{a.program ? a.program.name : <span className="text-neutral-500">None</span>}</td>
                        <td><div className="flex flex-wrap gap-1">{a.groups.length ? a.groups.map((g) => <Badge key={g.id} tone="purple">{g.name}</Badge>) : '—'}</div></td>
                        <td>{a.last_workout ? fmtDate(a.last_workout) : '—'}</td>
                        <td className="pr-4 text-right">
                          <button type="button" className={linkBtn} onClick={() => setModal({ type: 'athlete', id: a.id })}>Details</button>
                          <button type="button" className="ml-3 text-sm font-medium text-red-600 hover:text-red-800" onClick={() => setModal({ type: 'removeAthlete', athlete: a })}>Remove</button>
                        </td>
                      </tr>))}
                  </tbody>
                </table>
              </div>)}
          </section>
        </>
      )}

      {modal?.type === 'athlete' && <AthleteModal id={modal.id} onClose={() => setModal(null)} />}
      {modal?.type === 'group' && <GroupFormModal group={modal.group} orgs={data.orgs} onClose={() => setModal(null)} onSaved={done} />}
      {modal?.type === 'members' && liveGroup && <MembersModal group={liveGroup} athletes={data.athletes} onClose={() => setModal(null)} onSaved={done} />}
      {modal?.type === 'addAthlete' && <AddAthleteModal orgs={data.orgs} onClose={() => setModal(null)} onSaved={done} />}
      {modal?.type === 'removeAthlete' && (
        <ConfirmDialog title="Remove from organization?" confirmLabel="Remove athlete" busy={busy}
          onCancel={() => setModal(null)} onConfirm={confirmRemoveAthlete}
          message={`${modal.athlete.name} will be removed from your organization and lose access to its programs. Their account and personal records stay intact.`} />
      )}
      {modal?.type === 'delete' && (
        <ConfirmDialog title="Delete group?" busy={busy} onCancel={() => setModal(null)} onConfirm={confirmDelete}
          message={`“${modal.group.name}” will be deleted. Athletes stay on your team and keep their programs.`} />
      )}
    </main>
  )
}
