import { useEffect, useState } from 'react';
import { apiRequest } from '../services/api.js';
import { getCsrfToken } from '../services/authService.js';
import { useAuth } from '../hooks/useAuth.js';

// MyInvites — athlete side. Drop <MyInvites /> into the athlete dashboard
// (src/pages/dashboards/AthleteDashboard.jsx), inside the main content,
// so athletes see invites a coach sent them and can accept.
// Accepting calls POST /api/memberships/<id>/accept/ — only the invited
// athlete themself can do it (see backend-changes.md).
export default function MyInvites() {
  const { user } = useAuth();
  const [invites, setInvites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [acceptingId, setAcceptingId] = useState(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/api/memberships/');
      const list = Array.isArray(data) ? data : data.results || [];
      setInvites(list.filter((m) => m.user === user?.pk && m.status === 'invited'));
    } catch (err) {
      setError(err?.message || 'Could not load your invites.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (user) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  async function accept(membership) {
    setMsg('');
    setError('');
    setAcceptingId(membership.id);
    try {
      const csrfToken = await getCsrfToken();
      await apiRequest(`/api/memberships/${membership.id}/accept/`, {
        method: 'POST',
        body: {},
        csrfToken,
      });
      setMsg(`You're now a member of ${membership.organization_name || 'the organization'}.`);
      setInvites((list) => list.filter((m) => m.id !== membership.id));
    } catch (err) {
      setError(err?.data?.detail || err?.message || 'Could not accept the invite.');
    } finally {
      setAcceptingId(null);
    }
  }

  return (
    <section className="mt-6 rounded border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">Team invites</h2>
      {loading && (
        <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">Loading…</p>
      )}
      {!loading && error && (
        <p role="alert" className="mt-2 rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      )}
      {!loading && msg && (
        <p role="status" className="mt-2 rounded bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-950 dark:text-green-300">
          {msg}
        </p>
      )}
      {!loading && !error && invites.length === 0 && (
        <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">
          No pending invites. When a coach invites you to a team, it will show up here.
        </p>
      )}
      {!loading && invites.length > 0 && (
        <ul className="mt-3 divide-y divide-neutral-200 dark:divide-neutral-800">
          {invites.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <p className="font-medium text-neutral-900 dark:text-white">
                  {m.organization_name || `Organization #${m.organization}`}
                </p>
                <p className="text-sm text-neutral-600 dark:text-neutral-300">
                  Invited as {m.role_in_org}
                </p>
              </div>
              <button
                type="button"
                onClick={() => accept(m)}
                disabled={acceptingId === m.id}
                className="rounded bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-900 disabled:opacity-50 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400"
              >
                {acceptingId === m.id ? 'Accepting…' : 'Accept invite'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
