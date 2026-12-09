import { useEffect, useState } from 'react';
import { apiRequest } from '../services/api.js';
import { getCsrfToken } from '../services/authService.js';
import { useAuth } from '../hooks/useAuth.js';

// InvitePopup — athlete side. When a coach has invited this athlete to an
// organization (Membership status='invited'), show a modal popup so the
// athlete can accept immediately instead of hunting for the invite.
//
// Rendered from:
// - SubscriptionGate's athlete blocked page (an invited-but-not-accepted
//   athlete has no ACTIVE membership, so the gate blocks them before any
//   dashboard — the popup is their only way in), and
// - DashboardLayout (athletes who are already in a subscribed org but get
//   invited to another one).
//
// "Later" dismisses for the browser session only (sessionStorage); the
// nav badge in DashboardLayout keeps showing the pending count, and the
// invite stays acceptable from MyInvites on the profile/dashboard.
// Accepting reloads the page so the gate, nav badge, and org name all
// re-check against the new active membership.
export default function InvitePopup() {
  const { user, role } = useAuth();
  const [invites, setInvites] = useState([]);
  const [dismissed, setDismissed] = useState(
    () => sessionStorage.getItem('replab-invite-popup-dismissed') === '1'
  );
  const [acceptingId, setAcceptingId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user || role !== 'athlete') return;
    let cancelled = false;
    (async () => {
      try {
        const data = await apiRequest('/api/memberships/');
        const list = Array.isArray(data) ? data : data.results || [];
        if (!cancelled) {
          setInvites(list.filter((m) => m.user === user.pk && m.status === 'invited'));
        }
      } catch {
        // Popup is best-effort; MyInvites surfaces load errors in place.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, role]);

  if (role !== 'athlete' || dismissed || invites.length === 0) return null;

  async function accept(membership) {
    setError('');
    setAcceptingId(membership.id);
    try {
      const csrfToken = await getCsrfToken();
      await apiRequest(`/api/memberships/${membership.id}/accept/`, {
        method: 'POST',
        body: {},
        csrfToken,
      });
      sessionStorage.removeItem('replab-invite-popup-dismissed');
      window.location.reload();
    } catch (err) {
      setError(err?.data?.detail || err?.message || 'Could not accept the invite.');
      setAcceptingId(null);
    }
  }

  function dismiss() {
    sessionStorage.setItem('replab-invite-popup-dismissed', '1');
    setDismissed(true);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invite-popup-title"
    >
      <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-6 shadow-xl dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-start justify-between gap-3">
          <h2
            id="invite-popup-title"
            className="text-xl font-bold text-purple-900 dark:text-white"
          >
            Team invite{invites.length > 1 ? 's' : ''}
            <span className="ml-2 inline-flex min-w-6 items-center justify-center rounded-full bg-red-600 px-1.5 py-0.5 align-middle text-xs font-bold text-white">
              {invites.length}
            </span>
          </h2>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss invite popup"
            className="rounded px-2 py-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
          >
            ✕
          </button>
        </div>

        <p className="mt-2 text-sm text-neutral-700 dark:text-neutral-300">
          A coach invited you to join{' '}
          {invites.length > 1 ? 'these organizations' : 'an organization'}.
          Accept to unlock your training.
        </p>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
          >
            {error}
          </p>
        )}

        <ul className="mt-4 divide-y divide-neutral-200 dark:divide-neutral-800">
          {invites.map((m) => (
            <li
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-2 py-3"
            >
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

        <button
          type="button"
          onClick={dismiss}
          className="mt-4 w-full rounded border border-neutral-300 px-4 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-200 dark:hover:bg-neutral-800"
        >
          Later
        </button>
      </div>
    </div>
  );
}
