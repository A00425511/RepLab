import { Link, NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth.js'
import ThemeToggle from '../components/ThemeToggle.jsx'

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

          <Link
            to="/"
            className="text-2xl font-extrabold tracking-tight text-purple-900 dark:text-purple-400"
          >
            RepLab
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden text-sm text-neutral-600 sm:inline dark:text-neutral-300">
              {user?.username}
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

            <NavLink to="/exercises" className={linkCls}>Exercises</NavLink>
            <NavLink to="/profile" className={linkCls}>My Profile</NavLink>
          </nav>

        </div>
      </header>

      <div className="app-content">
        <Outlet />
      </div>

    </div>
  )
}
