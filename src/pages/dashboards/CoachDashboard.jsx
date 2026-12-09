import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth.js'

const coachFeatures = [
  {
    title: 'My Athletes',
    to: '/coach/athletes',
    description: 'View and manage your assigned athletes.',
  },
  {
    title: 'Workout Builder',
    to: '/coach/programs',
    description: 'Create and manage workout routines.',
  },
  {
    title: 'Program Management',
    to: '/coach/programs',
    description: 'Create and assign training programs.',
  },
  {
    title: 'Workout Scheduling',
    to: '/schedule',
    description: 'Schedule training sessions for athletes.',
  },
  {
    title: 'Athlete Performance',
    to: '/coach/athletes',
    description: 'Monitor athlete progress and personal records.',
  },
  {
    title: 'Subscription Management',
    description: 'Manage your training program offerings.',
  },
]

export default function CoachDashboard() {
  const { user, role } = useAuth()

  const displayName = (() => {
    const raw = (user?.first_name || user?.username || '').trim()
    return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : ''
  })()

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">

      <header>
        <h1 className="text-3xl font-bold text-purple-900 dark:text-white">Coach Dashboard</h1>
        <h2 className="mt-1 text-lg text-neutral-700 dark:text-neutral-300">Welcome, {displayName}!</h2>
        <p className="mt-2"><span className="rounded-full bg-purple-50 px-2.5 py-1 text-xs font-medium capitalize text-purple-900 dark:bg-purple-950 dark:text-purple-300">{role}</span></p>
      </header>

      <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {coachFeatures.map(feature => (
          <article
            key={feature.title}
            className="flex flex-col rounded-xl border border-neutral-200 p-5 transition hover:border-purple-700 hover:shadow-sm dark:border-neutral-800 dark:hover:border-purple-400"
          >
            <h3 className="font-semibold text-purple-900 dark:text-purple-300">{feature.title}</h3>
            <p className="mt-1 flex-1 text-sm text-neutral-600 dark:text-neutral-300">{feature.description}</p>
            {feature.to ? (
              <Link to={feature.to} className="mt-4 text-sm font-semibold text-purple-700 hover:underline dark:text-purple-400">Open →</Link>
            ) : (
              <small className="mt-4 text-neutral-500">Coming soon</small>
            )}
          </article>
        ))}

        <article className="flex flex-col rounded-xl border border-neutral-200 p-5 transition hover:border-purple-700 hover:shadow-sm dark:border-neutral-800 dark:hover:border-purple-400">
          <h3 className="font-semibold text-purple-900 dark:text-purple-300">My Profile</h3>
          <p className="mt-1 flex-1 text-sm text-neutral-600 dark:text-neutral-300">View your account information.</p>
          <Link to="/profile" className="mt-4 text-sm font-semibold text-purple-700 hover:underline dark:text-purple-400">View Profile →</Link>
        </article>
      </section>

    </main>
  )
}