import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth.js'

const adminFeatures = [
  {
    title: 'User Management',
    description: 'Manage platform user accounts.',
  },
  {
    title: 'Role Management',
    description: 'Manage user roles and permissions.',
  },
  {
    title: 'Coach Management',
    description: 'Oversee registered coaches.',
  },
  {
    title: 'Program Management',
    description: 'Oversee training programs.',
  },
  {
    title: 'Subscription Management',
    description: 'Monitor platform subscriptions.',
  },
  {
    title: 'Platform Analytics',
    description: 'Monitor platform activity and performance.',
  },
]

export default function AdminDashboard() {
  const { user, role } = useAuth()

  const displayName = (() => {
    const raw = (user?.first_name || user?.username || '').trim()
    return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : ''
  })()

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:py-10">

      <header>
        <h1 className="text-3xl font-extrabold tracking-tight text-purple-900 sm:text-4xl dark:text-white">Admin Dashboard</h1>
        <p className="mt-1 max-w-xl text-neutral-600 dark:text-neutral-300">
          Welcome, {displayName}! Oversee users, coaches, programs and platform activity.
        </p>
        <p className="mt-3">
          <span className="rounded-full bg-purple-50 px-2.5 py-1 text-xs font-medium capitalize text-purple-900 dark:bg-purple-950 dark:text-purple-300">{role}</span>
        </p>
      </header>

      <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {adminFeatures.map(feature => (
          <article
            key={feature.title}
            className="flex flex-col rounded-xl border border-neutral-200 bg-white p-5 shadow-sm transition hover:border-purple-700 hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900/40 dark:shadow-none dark:hover:border-purple-400"
          >
            <h3 className="font-semibold text-purple-900 dark:text-purple-300">{feature.title}</h3>
            <p className="mt-1 flex-1 text-sm text-neutral-600 dark:text-neutral-300">{feature.description}</p>
            <span className="mt-4 w-fit rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">Coming soon</span>
          </article>
        ))}

        <article className="flex flex-col rounded-xl border border-neutral-200 bg-white p-5 shadow-sm transition hover:border-purple-700 hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900/40 dark:shadow-none dark:hover:border-purple-400">
          <h3 className="font-semibold text-purple-900 dark:text-purple-300">My Profile</h3>
          <p className="mt-1 flex-1 text-sm text-neutral-600 dark:text-neutral-300">View your account information.</p>
          <Link to="/profile" className="mt-4 text-sm font-semibold text-purple-700 hover:underline dark:text-purple-400">View Profile →</Link>
        </article>
      </section>

    </main>
  )
}