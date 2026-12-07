import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { apiRequest } from '../services/api';

// MyRecords — personal records page. Deliberately UNGATED for athletes:
// an athlete can always see their own personal records, even if they are
// not in an organization or their organization has not subscribed. The
// backend already restricts GET /api/personal-records/ to the requesting
// user (IsOwner + get_queryset filters to the requester), so this page only
// ever shows the logged-in user's own records — never anyone else's.
// The exercise library (/exercises) is the opposite: coach/admin only,
// athletes never get it. Do not move this page into the gated group.
export default function MyRecords() {
  const { user } = useAuth();
  const [records, setRecords] = useState(null);
  const [exerciseNames, setExerciseNames] = useState({});
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const listOf = (data) => (Array.isArray(data) ? data : data?.results || []);
    (async () => {
      try {
        const [recData, exData] = await Promise.all([
          apiRequest('/api/personal-records/'),
          apiRequest('/api/exercises/'),
        ]);
        if (cancelled) return;
        const names = {};
        listOf(exData).forEach((e) => {
          names[e.id] = e.name;
        });
        setExerciseNames(names);
        // Newest first.
        const recs = listOf(recData).sort((a, b) =>
          String(b.date || '').localeCompare(String(a.date || ''))
        );
        setRecords(recs);
      } catch {
        if (!cancelled) setError('Could not load your personal records.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">
        My personal records
      </h1>
      <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">
        Your own records{user?.username ? `, ${user.username}` : ''} — these
        stay visible even if you&apos;re not in an organization yet.
      </p>

      {error && (
        <p className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
          {error}
        </p>
      )}

      {records === null && !error && (
        <p className="mt-6 text-sm text-neutral-600 dark:text-neutral-300">
          Loading your records…
        </p>
      )}

      {records !== null && records.length === 0 && (
        <p className="mt-6 text-sm text-neutral-600 dark:text-neutral-300">
          No personal records yet. Once you log a workout, your best lifts
          will show up here.
        </p>
      )}

      {records !== null && records.length > 0 && (
        <ul className="mt-6 space-y-3">
          {records.map((r) => (
            <li
              key={r.id}
              className="rounded border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900"
            >
              <p className="font-semibold text-neutral-900 dark:text-white">
                {exerciseNames[r.exercise] || `Exercise #${r.exercise}`}
              </p>
              <p className="mt-1 text-sm text-neutral-700 dark:text-neutral-300">
                {r.weight} × {r.reps}
                {r.date ? ` — ${r.date}` : ''}
              </p>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-8">
        <Link
          to="/profile"
          className="inline-block rounded bg-purple-700 px-4 py-2 font-semibold text-white hover:bg-purple-900 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400"
        >
          Back to your profile
        </Link>
      </div>
    </div>
  );
}
