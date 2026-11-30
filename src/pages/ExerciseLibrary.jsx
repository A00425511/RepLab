import { useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import { getCsrfToken } from '../services/authService';
import Nav from '../components/Nav';

const LATERALITY_OPTIONS = [
  { value: 'bilateral', label: 'Bilateral' },
  { value: 'unilateral', label: 'Unilateral' },
];

const CONTRACTION_OPTIONS = [
  { value: 'concentric', label: 'Concentric' },
  { value: 'eccentric', label: 'Eccentric' },
  { value: 'isometric', label: 'Isometric' },
];

// Basic exercise library — behind login only, super basic by design.
// Lists exercises from /api/exercises/, with search + filters, and a small
// form to add a new one. Uses Mo's apiRequest helper (PR #4) so the cookie
// + CSRF handling is covered. Requires PR #4 merged (src/services).
export default function ExerciseLibrary() {
  const [exercises, setExercises] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [muscleFilter, setMuscleFilter] = useState('');
  const [lateralityFilter, setLateralityFilter] = useState('');
  const [contractionFilter, setContractionFilter] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [muscleGroup, setMuscleGroup] = useState('');
  const [description, setDescription] = useState('');
  const [laterality, setLaterality] = useState('bilateral');
  const [contractionType, setContractionType] = useState('concentric');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest('/api/exercises/')
      .then((data) => {
        if (!active) return;
        setExercises(Array.isArray(data) ? data : data.results || []);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'Could not load exercises.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const muscleGroups = [...new Set(exercises.map((e) => e.muscle_group).filter(Boolean))].sort();

  const filtered = exercises.filter((e) => {
    const q = search.trim().toLowerCase();
    if (q && !`${e.name} ${e.description || ''}`.toLowerCase().includes(q)) return false;
    if (muscleFilter && e.muscle_group !== muscleFilter) return false;
    if (lateralityFilter && e.laterality !== lateralityFilter) return false;
    if (contractionFilter && e.contraction_type !== contractionFilter) return false;
    return true;
  });

  async function handleAdd(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      const csrfToken = await getCsrfToken();
      const created = await apiRequest('/api/exercises/', {
        method: 'POST',
        body: {
          name: name.trim(),
          muscle_group: muscleGroup.trim(),
          description: description.trim(),
          laterality,
          contraction_type: contractionType,
        },
        csrfToken,
      });
      setExercises((prev) => [created, ...prev]);
      setName('');
      setMuscleGroup('');
      setDescription('');
      setLaterality('bilateral');
      setContractionType('concentric');
      setShowForm(false);
    } catch (err) {
      const first = err.data ? Object.values(err.data).flat()[0] : null;
      setFormError(
        typeof first === 'string'
          ? first
          : err.message || 'Could not add exercise.'
      );
    } finally {
      setBusy(false);
    }
  }

  const inputCls =
    'w-full rounded border border-neutral-300 px-3 py-2 text-neutral-900 placeholder:text-neutral-400 focus:border-purple-700 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:focus:border-purple-400';

  const selectCls = `${inputCls} bg-white dark:bg-neutral-900`;

  return (
    <div className="min-h-screen bg-white dark:bg-neutral-950">
      <Nav />
      <main className="mx-auto max-w-6xl px-4 py-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold text-purple-900 dark:text-white">
            Exercise Library
          </h1>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="rounded bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-900 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400"
          >
            {showForm ? 'Cancel' : 'Add exercise'}
          </button>
        </div>

        {showForm && (
          <form
            onSubmit={handleAdd}
            className="mt-6 space-y-4 rounded-xl border border-neutral-200 p-5 dark:border-neutral-800"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ex-name" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
                  Name
                </label>
                <input
                  id="ex-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputCls}
                  placeholder="e.g. Bench Press"
                />
              </div>
              <div>
                <label htmlFor="ex-muscle" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
                  Muscle group
                </label>
                <input
                  id="ex-muscle"
                  type="text"
                  required
                  value={muscleGroup}
                  onChange={(e) => setMuscleGroup(e.target.value)}
                  className={inputCls}
                  placeholder="e.g. Chest"
                />
              </div>
              <div>
                <label htmlFor="ex-laterality" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
                  Unilateral / Bilateral
                </label>
                <select
                  id="ex-laterality"
                  value={laterality}
                  onChange={(e) => setLaterality(e.target.value)}
                  className={selectCls}
                >
                  {LATERALITY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ex-contraction" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
                  Contraction type
                </label>
                <select
                  id="ex-contraction"
                  value={contractionType}
                  onChange={(e) => setContractionType(e.target.value)}
                  className={selectCls}
                >
                  {CONTRACTION_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="ex-desc" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
                Description
              </label>
              <textarea
                id="ex-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={inputCls}
                rows={3}
                placeholder="How to perform it, cues, notes…"
              />
            </div>
            {formError && (
              <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
                {formError}
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="rounded bg-purple-700 px-4 py-2.5 font-semibold text-white hover:bg-purple-900 disabled:opacity-50 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400"
            >
              {busy ? 'Adding…' : 'Add exercise'}
            </button>
          </form>
        )}

        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search exercises…"
            aria-label="Search exercises"
            className={inputCls}
          />
          <select
            value={muscleFilter}
            onChange={(e) => setMuscleFilter(e.target.value)}
            aria-label="Filter by muscle group"
            className={selectCls}
          >
            <option value="">All muscle groups</option>
            {muscleGroups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          <select
            value={lateralityFilter}
            onChange={(e) => setLateralityFilter(e.target.value)}
            aria-label="Filter by unilateral or bilateral"
            className={selectCls}
          >
            <option value="">Unilateral / Bilateral</option>
            {LATERALITY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <select
            value={contractionFilter}
            onChange={(e) => setContractionFilter(e.target.value)}
            aria-label="Filter by contraction type"
            className={selectCls}
          >
            <option value="">All contraction types</option>
            {CONTRACTION_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        {loading && (
          <p role="status" className="mt-8 text-neutral-600 dark:text-neutral-300">
            Loading exercises…
          </p>
        )}

        {error && (
          <p role="alert" className="mt-8 rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
            {error}
          </p>
        )}

        {!loading && !error && filtered.length === 0 && (
          <p className="mt-8 text-neutral-600 dark:text-neutral-300">
            No exercises match. Try clearing a filter — or add the first one.
          </p>
        )}

        {!loading && !error && filtered.length > 0 && (
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((ex) => (
              <li
                key={ex.id}
                className="rounded-xl border border-neutral-200 p-5 dark:border-neutral-800"
              >
                <h2 className="font-semibold text-purple-900 dark:text-purple-300">
                  {ex.name}
                </h2>
                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
                  {ex.muscle_group}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className="rounded-full bg-purple-50 px-2.5 py-1 text-xs font-medium text-purple-900 dark:bg-purple-950 dark:text-purple-300">
                    {ex.laterality === 'unilateral' ? 'Unilateral' : 'Bilateral'}
                  </span>
                  <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                    {ex.contraction_type
                      ? ex.contraction_type.charAt(0).toUpperCase() + ex.contraction_type.slice(1)
                      : 'Concentric'}
                  </span>
                </div>
                {ex.description && (
                  <p className="mt-3 text-sm text-neutral-600 dark:text-neutral-300">
                    {ex.description}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
