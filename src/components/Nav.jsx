import { Link } from 'react-router-dom';
import ThemeToggle from './ThemeToggle';

export default function Nav() {
  return (
    <header className="border-b border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950">
      <nav className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
        <Link
          to="/"
          className="text-2xl font-extrabold tracking-tight text-purple-900 dark:text-purple-400"
        >
          RepLab
        </Link>

        <div className="flex items-center gap-2 sm:gap-3">
          <Link
            to="/#about"
            className="hidden rounded px-2 py-1.5 text-sm font-medium text-neutral-700 hover:text-purple-900 sm:inline dark:text-neutral-300 dark:hover:text-purple-300"
          >
            About
          </Link>
          <ThemeToggle />
          <Link
            to="/login"
            className="rounded px-3 py-1.5 text-sm font-medium text-purple-900 hover:bg-purple-50 dark:text-purple-300 dark:hover:bg-neutral-900"
          >
            Log in
          </Link>
          <Link
            to="/signup"
            className="rounded bg-purple-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-purple-900 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400"
          >
            Sign up
          </Link>
        </div>
      </nav>
    </header>
  );
}
