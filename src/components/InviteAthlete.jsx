import { useEffect, useState } from 'react';
import { apiRequest } from '../services/api.js';
import { getCsrfToken } from '../services/authService.js';

const inputCls =
  'w-full rounded border border-neutral-300 px-3 py-2 text-neutral-900 placeholder:text-neutral-400 focus:border-purple-700 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:focus:border-purple-400';

const labelCls = 'mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300';

const btnPrimaryCls =
  'rounded bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-900 disabled:opacity-50 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400';

// InviteAthlete — coach-side invite form. Drop it into CoachAthletes.jsx,
// e.g. as a section under the Athletes table, or behind an "Invite athlete"
// button next to the existing "Add athlete" button:
//
//   import InviteAthlete from './InviteAthlete';
//   ...
//   <InviteAthlete organizations={data.orgs} />
//
// (Or pass organizationId={someOrgId} to lock it to one org and hide the
// dropdown.)
//
// How it differs from the existing "Add athlete" modal: that one adds the
// athlete directly (active membership, via POST /api/athletes/). This one
// sends an INVITE — a Membership with status='invited' — and the athlete
// accepts it themself from their dashboard (see MyInvites.jsx).
export default function InviteAthlete({ organizations = [], organizationId = null, onInvited }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [org, setOrg] = useState(organizationId ? String(organizationId) : '');
  const [invites, setInvites] = useState([]);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadingInvites, setLoadingInvites] = useState(false);

  const effectiveOrg = organizationId ? String(organizationId) : org;

  // Default to the first org when the parent hands us a list.
  useEffect(() => {
    if (!organizationId && !org && organizations.length > 0) {
      setOrg(String(organizations[0].id));
    }
  }, [organizations, organizationId, org]);

  async function loadInvites(orgId) {
    if (!orgId) {
      setInvites([]);
      return;
    }
    setLoadingInvites(true);
    try {
      const data = await apiRequest('/api/memberships/');
      const list = Array.isArray(data) ? data : data.results || [];
      setInvites(
        list.filter((m) => String(m.organization) === String(orgId) && m.status === 'invited')
      );
    } catch {
      setInvites([]);
    } finally {
      setLoadingInvites(false);
    }
  }

  useEffect(() => {
    loadInvites(effectiveOrg);
    // Reload when the org changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveOrg]);

  async function submit(e) {
    e.preventDefault();
    setMsg('');
    setError('');
    if (!name.trim()) {
      setError("Enter the athlete's name.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (!effectiveOrg) {
      setError('Pick an organization first.');
      return;
    }
    setBusy(true);
    try {
      const csrfToken = await getCsrfToken();
      await apiRequest('/api/memberships/invite/', {
        method: 'POST',
        body: {
          email: email.trim(),
          organization: Number(effectiveOrg),
          role_in_org: 'athlete',
        },
        csrfToken,
      });
      setMsg(`Invite sent to ${name.trim()} (${email.trim()}). They can accept it from their dashboard.`);
      setName('');
      setEmail('');
      if (onInvited) onInvited();
      loadInvites(effectiveOrg);
    } catch (err) {
      const data = err?.data || {};
      const detail =
        data.detail ||
        (Array.isArray(data.email) ? data.email.join(' ') : null) ||
        (Array.isArray(data.organization) ? data.organization.join(' ') : null) ||
        (Array.isArray(data.role_in_org) ? data.role_in_org.join(' ') : null) ||
        err.message;
      setError(detail || 'Could not send the invite.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6 rounded border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">Invite athlete</h2>
      <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
        Send an invite by name and email. The athlete accepts it from their dashboard — they need a RepLab account first.
      </p>

      <form onSubmit={submit} className="mt-3 space-y-3">
        <div>
          <label htmlFor="invite-name" className={labelCls}>Athlete name</label>
          <input
            id="invite-name"
            className={inputCls}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Jordan Smith"
          />
        </div>
        <div>
          <label htmlFor="invite-email" className={labelCls}>Athlete email</label>
          <input
            id="invite-email"
            type="email"
            className={inputCls}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="athlete@example.com"
          />
        </div>
        {!organizationId && organizations.length > 1 && (
          <div>
            <label htmlFor="invite-org" className={labelCls}>Organization</label>
            <select
              id="invite-org"
              className={inputCls}
              value={org}
              onChange={(e) => setOrg(e.target.value)}
            >
              {organizations.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          </div>
        )}
        {error && (
          <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
            {error}
          </p>
        )}
        {msg && (
          <p role="status" className="rounded bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-950 dark:text-green-300">
            {msg}
          </p>
        )}
        <button type="submit" disabled={busy} className={btnPrimaryCls}>
          {busy ? 'Sending…' : 'Send invite'}
        </button>
      </form>

      <div className="mt-5">
        <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">Pending invites</h3>
        {loadingInvites ? (
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">Loading…</p>
        ) : invites.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">No pending invites for this organization.</p>
        ) : (
          <ul className="mt-2 divide-y divide-neutral-200 text-sm dark:divide-neutral-800">
            {invites.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 py-2">
                <span className="text-neutral-800 dark:text-neutral-200">
                  {m.user_email || m.username || `User #${m.user}`}
                  {m.username && m.user_email ? ` (${m.username})` : ''}
                </span>
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                  Invited — waiting to accept
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
