import { Link } from 'react-router-dom';

export default function Hero() {
  return (
    <section className="bg-white dark:bg-neutral-950">
      <div className="mx-auto max-w-6xl px-4 py-16 text-center sm:py-24">
        <h1 className="text-4xl font-extrabold tracking-tight text-purple-900 sm:text-6xl dark:text-white">
          Train smarter. Get stronger.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-neutral-600 dark:text-neutral-300">
          RepLab helps coaches deliver curated training programs — and athletes log
          every set, track personal records, and see their progress.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            to="/signup"
            className="rounded bg-purple-700 px-6 py-3 text-base font-semibold text-white hover:bg-purple-900 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400"
          >
            Get started
          </Link>
          <Link
            to="/login"
            className="rounded border border-purple-700 px-6 py-3 text-base font-semibold text-purple-900 hover:bg-purple-50 dark:border-purple-400 dark:text-purple-300 dark:hover:bg-neutral-900"
          >
            Log in
          </Link>
        </div>
      </div>
    </section>
  );
}
