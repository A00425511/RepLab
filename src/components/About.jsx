export default function About() {
  return (
    <section
      id="about"
      className="border-t border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950"
    >
      <div className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="text-3xl font-bold text-purple-900 dark:text-white">
          What is RepLab?
        </h2>
        <p className="mt-4 max-w-3xl text-lg text-neutral-600 dark:text-neutral-300">
          RepLab is a strength &amp; conditioning platform. Coaches build programs and
          assign workouts, athletes log their training and track personal records,
          and everything lives in one place — no spreadsheets, no group-chat programs.
        </p>

        <div className="mt-8 grid gap-6 sm:grid-cols-3">
          <div className="rounded-xl border border-neutral-200 p-5 dark:border-neutral-800">
            <h3 className="font-semibold text-purple-900 dark:text-purple-300">For coaches</h3>
            <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">
              Build workouts from the exercise library, assemble programs, and assign
              sessions by date.
            </p>
          </div>
          <div className="rounded-xl border border-neutral-200 p-5 dark:border-neutral-800">
            <h3 className="font-semibold text-purple-900 dark:text-purple-300">For athletes</h3>
            <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">
              See today&apos;s session, log your sets, and watch your personal records
              climb.
            </p>
          </div>
          <div className="rounded-xl border border-neutral-200 p-5 dark:border-neutral-800">
            <h3 className="font-semibold text-purple-900 dark:text-purple-300">For teams</h3>
            <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">
              One org, scoped access — coaches manage their groups, athletes only see
              their own training.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
