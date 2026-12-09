import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth.js'
import { apiRequest } from '../services/api'
import ThemeToggle from '../components/ThemeToggle.jsx'
import InvitePopup from '../components/InvitePopup.jsx'

const dashboardRoutes = new Map([
  ['athlete', '/athlete/dashboard'],
  ['coach', '/coach/dashboard'],
  ['admin', '/admin/dashboard'],
])

const linkCls = ({ isActive }) =>
  `rounded px-3 py-1.5 text-sm font-medium whitespace-nowrap ${
    isActive
      ? 'bg-purple-50 text-purple-900 dark:bg-neutral-900 dark:text-purple-300'
      : 'text-neutral-700 hover:text-purple-900 dark:text-neutral-300 dark:hover:text-purple-300'
  }`

export default function DashboardLayout() {
  const {
    user,
    role,
    logout,
    busy,
  } = useAuth()

  const dashboardPath =
    dashboardRoutes.get(role) || '/dashboard'

  const displayName = (() => {
    const raw = (user?.first_name || user?.username || '').trim()
    return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : ''
  })()

  // Subscribe vs Plan: for coaches ONLY, the nav shows "Subscribe" until
  // one of their orgs is subscribed, then the link moves to the END of the
  // nav and renames to "Plan" (it points at /subscribe either way — that
  // page shows the current plan and how to change it once subscribed).
  // Site admins are RepLab, not an org, so they never subscribe and never
  // see this link. Athletes never see it either. If the check fails we
  // default to "Subscribe" — the SubscriptionGate is the real enforcer,
  // this is just the nav label.
  //
  // Org name next to the logo ("RepLab for Insight"): the org the user
  // belongs to — owned org first, then one they coach in, then one they
  // are a member of. No org → just "RepLab". Same fetch feeds both.
  const [hasSubscribedOrg, setHasSubscribedOrg] = useState(false)
  const [orgName, setOrgName] = useState('')
  const [pendingInvites, setPendingInvites] = useState(0)

  // Shared fetch for the nav + header: subscription status (Subscribe vs
  // Plan) and the display org name ("RepLab for {org}"). Runs on mount and
  // again whenever something updates the org (e.g. a rename on the Plan
  // page dispatches 'replab-org-updated').
  const refreshOrgInfo = async () => {
    if (!user) return
    try {
      const [orgData, memberData] = await Promise.all([
        apiRequest('/api/organizations/'),
        apiRequest('/api/memberships/'),
      ])
      const orgList = Array.isArray(orgData) ? orgData : orgData.results || []
      const memberList = Array.isArray(memberData) ? memberData : memberData.results || []
      const myMemberships = memberList.filter(
        (m) => m.user === user.pk && m.status === 'active'
      )
      setPendingInvites(
        memberList.filter((m) => m.user === user.pk && m.status === 'invited').length
      )
      const coachOrgIds = new Set(
        myMemberships
          .filter((m) => m.role_in_org === 'coach')
          .map((m) => m.organization)
      )
      const subscribed = orgList.some(
        (o) => (o.owner === user.pk || coachOrgIds.has(o.id)) && o.subscription_plan != null
      )
      setHasSubscribedOrg(subscribed)
      // Display org: owned first, then coached, then any active membership.
      // Site admins ARE RepLab — they never get an org suffix, even if
      // they own an org. Plain "RepLab" for them.
      const owned = orgList.filter((o) => o.owner === user.pk)
      const coached = orgList.filter((o) => coachOrgIds.has(o.id))
      const membered = orgList.filter((o) =>
        myMemberships.some((m) => m.organization === o.id)
      )
      const displayOrg =
        role === 'admin'
          ? null
          : owned[0] || coached[0] || membered[0] || null
      setOrgName(displayOrg ? displayOrg.name : '')
    } catch {
      setHasSubscribedOrg(false)
      setOrgName('')
      setPendingInvites(0)
    }
  }

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      if (cancelled) return
      await refreshOrgInfo()
    }
    load()
    window.addEventListener('replab-org-updated', refreshOrgInfo)
    return () => {
      cancelled = true
      window.removeEventListener('replab-org-updated', refreshOrgInfo)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, role])

  async function handleLogout() {
    try {
      await logout()
    } catch (error) {
      console.error('Logout failed:', error.message)
    }
  }

  return (
    <div className="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-white">

      <header className="border-b border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">

          <div className="flex items-baseline gap-2">
            <Link
              to="/"
              className="text-2xl font-extrabold tracking-tight text-purple-900 dark:text-purple-400"
            >
              RepLab
            </Link>
            {orgName && (
              <span className="text-lg font-semibold text-neutral-500 dark:text-neutral-400">
                for {orgName}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden text-sm text-neutral-600 sm:inline dark:text-neutral-300">
              {displayName}
              <span className="ml-2 rounded-full bg-purple-50 px-2 py-0.5 text-xs font-medium capitalize text-purple-900 dark:bg-purple-950 dark:text-purple-300">
                {role}
              </span>
            </span>
            <ThemeToggle />
            <button
              type="button"
              onClick={handleLogout}
              disabled={busy}
              className="rounded border border-purple-700 px-3 py-1.5 text-sm font-semibold text-purple-900 hover:bg-purple-50 disabled:opacity-50 dark:border-purple-400 dark:text-purple-300 dark:hover:bg-neutral-900"
            >
              {busy ? 'Signing out...' : 'Logout'}
            </button>
          </div>

          <nav
            className="-mx-1 flex w-full gap-1 overflow-x-auto pb-1"
            aria-label="Main navigation"
          >
            <NavLink to={dashboardPath} className={linkCls}>
              Dashboard
              {role === 'athlete' && pendingInvites > 0 && (
                <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-red-600 px-1 py-0.5 text-[11px] font-bold text-white">
                  {pendingInvites}
                </span>
              )}
            </NavLink>

            {role === 'athlete' && (
              <>
                <NavLink to="/athlete/today" className={linkCls}>Today</NavLink>
                <NavLink to="/athlete/history" className={linkCls}>History</NavLink>
              </>
            )}

            {role === 'coach' && (
              <>
                <NavLink to="/coach/athletes" className={linkCls}>Athletes</NavLink>
                <NavLink to="/coach/programs" className={linkCls}>Programs</NavLink>
              </>
            )}

            {(role === 'athlete' || role === 'coach') && (
              <NavLink to="/schedule" className={linkCls}>Schedule</NavLink>
            )}

            {/* Subscribe — coach ONLY, only while NOT subscribed.
                Once an org is subscribed this link moves to the end of the
                nav and renames to "Plan" (see below). Site admins are
                RepLab, not an org, so they never subscribe — no link. */}
            {role === 'coach' && !hasSubscribedOrg && (
              <NavLink to="/subscribe" className={linkCls}>Subscribe</NavLink>
            )}

            {/* Exercise library — coach/admin ONLY. Athletes never get it,
                even in a subscribed org (the route is RoleRoute-gated too;
                hiding the link keeps athletes from seeing a dead end). */}
            {role !== 'athlete' && (
              <NavLink to="/exercises" className={linkCls}>Exercises</NavLink>
            )}

            {/* Plans — platform admin only. The plan management page
                (/admin/plans): add, edit, delete plans and pick which orgs
                each plan is offered to. Without this link the admin had to
                type the URL by hand. */}
            {role === 'admin' && (
              <NavLink to="/admin/plans" className={linkCls}>Plans</NavLink>
            )}
            <NavLink to="/profile" className={linkCls}>My Profile</NavLink>

            {/* Plan — coach ONLY, only once subscribed. Same page as
                Subscribe (/subscribe); it shows the current plan and how to
                change it. Sits at the END of the nav. Admins don't
                subscribe orgs, so they never see this. */}
            {role === 'coach' && hasSubscribedOrg && (
              <NavLink to="/subscribe" className={linkCls}>Plan</NavLink>
            )}
          </nav>

        </div>
      </header>

      <div className="app-content">
        <Outlet />
      </div>

      {role === 'athlete' && <InvitePopup />}
    </div>
  )
}
