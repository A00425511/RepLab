import { useEffect, useState } from 'react';
import { Link, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { apiRequest } from '../services/api';
import InvitePopup from './InvitePopup.jsx';

// Page shell — same as DashboardLayout's outer div, so the blocked page
// looks like the rest of the app instead of a floating card on a bare
// white body. The gate renders OUTSIDE DashboardLayout (it replaces the
// <Outlet />, so the layout never mounts when blocked), which is why the
// background was missing: the card picked up dark-mode classes while the
// page behind it stayed white.
const pageCls =
  'min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-white';

const cardCls =
  'rounded border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900';

const btnPrimaryCls =
  'inline-block rounded bg-purple-700 px-4 py-2 font-semibold text-white hover:bg-purple-900 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400';

const btnSecondaryCls =
  'inline-block rounded border border-neutral-300 px-4 py-2 font-semibold text-neutral-700 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-200 dark:hover:bg-neutral-800';

// SubscriptionGate — layout route. Enforces "no subscription, no access" on
// the dashboard routes it wraps. Use it inside <ProtectedRoute>, around the
// gated routes (see App-routes.md). It is a layout route like ProtectedRoute
// and RoleRoute: it renders <Outlet /> when the user may proceed.
//
// Per-role behavior:
// - admin (platform admin): always through. Admins manage PaymentPlans and
//   the platform; they do not need a subscription.
// - coach: through if they OWN at least one org with a subscription_plan set,
//   OR are an active coach member (role_in_org 'coach', status 'active') of a
//   subscribed org. Otherwise redirected to /subscribe (they are the ones who
//   can subscribe an org, so the redirect is actionable). The "or coaches in"
//   half matches SubscribePage, which lists orgs the user owns OR coaches in;
//   without it, a coach who only coaches in (never owns) a subscribed org
//   would be stuck: redirected to subscribe but unable to subscribe it
//   (org writes are owner-only). To restrict to owner-only, drop the
//   memberships fetch and the coachedSubscribed check below.
// - athlete: athletes never subscribe themselves. Through if at least one of
//   their ACTIVE memberships belongs to an org with a subscription_plan set.
//   Otherwise they see a message page (not a redirect — they cannot subscribe,
//   so sending them to /subscribe would be a dead end). No active memberships
//   at all gets a different message ("not in an organization yet").
// - The gate only does GETs, so no CSRF token is needed for the checks.
// - While the check is running it renders a "Checking subscription…"
//   placeholder — it never flashes the dashboard first.
// - If the API calls fail it renders an error card with a Retry button
//   (fail closed, but recoverable) instead of silently letting anyone in.
// - The gate refetches every time it mounts. That is deliberate: after a
//   coach subscribes (Subscribe → checkout → success → back to /dashboard)
//   the gate remounts and sees the newly attached plan, so they get straight
//   in with no stale "not subscribed" state.
//
// Two rules the gate itself does NOT enforce (they live in App.jsx routing):
// - The exercise library (/exercises) is coach/admin ONLY. Athletes never
//   get it, even in a subscribed org. That is enforced by a RoleRoute in
//   App.jsx, not by this gate — and the DashboardLayout nav must hide the
//   Exercises link from athletes (see App-routes.md §2/§4).
// - Personal records (/my-records) are UNGATED for athletes. An athlete
//   can always see their own records, even with no organization or no
//   subscription. That page lives in the ungated DashboardLayout group in
//   App.jsx, and the athlete blocked pages below link to it. The backend
//   already restricts /api/personal-records/ to the requesting user, so an
//   athlete only ever sees their own records.
//
// An org is "subscribed" when subscription_plan is NOT null. There is no
// expiry date in the model, so a plan attached = subscribed.
export default function SubscriptionGate() {
  const { user, role, isLoading, logout } = useAuth();
  const navigate = useNavigate();
  const userId = user?.pk;
  const [status, setStatus] = useState('checking');
  const [memberOrgNames, setMemberOrgNames] = useState([]);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (isLoading) return;
    if (!userId) return; // ProtectedRoute handles unauthenticated users.
    if (role === 'admin') {
      setStatus('allowed');
      return;
    }
    let cancelled = false;
    setStatus('checking');
    const listOf = (data) => (Array.isArray(data) ? data : data?.results || []);
    const isSubscribed = (org) => org && org.subscription_plan != null;

    (async () => {
      try {
        if (role === 'coach') {
          const [orgData, memberData] = await Promise.all([
            apiRequest('/api/organizations/'),
            apiRequest('/api/memberships/'),
          ]);
          if (cancelled) return;
          const orgs = listOf(orgData);
          const ownedSubscribed = orgs.some(
            (o) => o.owner === userId && isSubscribed(o)
          );
          const coachedOrgIds = new Set(
            listOf(memberData)
              .filter(
                (m) =>
                  m.user === userId &&
                  m.role_in_org === 'coach' &&
                  m.status === 'active'
              )
              .map((m) => m.organization)
          );
          const coachedSubscribed = orgs.some(
            (o) => coachedOrgIds.has(o.id) && isSubscribed(o)
          );
          setStatus(
            ownedSubscribed || coachedSubscribed ? 'allowed' : 'coach-blocked'
          );
        } else if (role === 'athlete') {
          const [memberData, orgData] = await Promise.all([
            apiRequest('/api/memberships/'),
            apiRequest('/api/organizations/'),
          ]);
          if (cancelled) return;
          const mine = listOf(memberData).filter(
            (m) => m.user === userId && m.status === 'active'
          );
          if (mine.length === 0) {
            setStatus('athlete-no-org');
            return;
          }
          const orgById = new Map(listOf(orgData).map((o) => [o.id, o]));
          setMemberOrgNames(
            mine
              .map((m) => orgById.get(m.organization)?.name)
              .filter(Boolean)
          );
          const subscribed = mine.some((m) =>
            isSubscribed(orgById.get(m.organization))
          );
          setStatus(subscribed ? 'allowed' : 'athlete-blocked');
        } else {
          setStatus('error');
        }
      } catch {
        if (!cancelled) setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isLoading, userId, role, retryCount]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  if (isLoading || status === 'checking') {
    return (
      <div className={pageCls}>
        <div className="mx-auto max-w-3xl px-4 py-8">
          <p className="text-sm text-neutral-600 dark:text-neutral-300">
            Checking subscription…
          </p>
        </div>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  if (status === 'allowed') return <Outlet />;
  if (status === 'coach-blocked') return <Navigate to="/subscribe" replace />;

  if (status === 'athlete-blocked' || status === 'athlete-no-org') {
    const noOrg = status === 'athlete-no-org';
    return (
      <div className={pageCls}>
        <InvitePopup />
        <div className="mx-auto max-w-xl px-4 py-8">
          <div className={cardCls}>
          <h1 className="text-xl font-bold text-neutral-900 dark:text-white">
            {noOrg
              ? "You're not in an organization yet"
              : 'Subscription required'}
          </h1>
          <p className="mt-3 text-sm text-neutral-700 dark:text-neutral-300">
            {noOrg
              ? "You're not a member of any organization yet. Ask your coach to invite you — once you're in and your organization is subscribed, the app unlocks."
              : "Your organization hasn't subscribed yet — ask your coach to subscribe to unlock the app."}
          </p>
          {!noOrg && memberOrgNames.length > 0 && (
            <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
              You&apos;re in: {memberOrgNames.join(', ')}.
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/my-records" className={btnPrimaryCls}>
              View your personal records
            </Link>
            <Link to="/profile" className={btnSecondaryCls}>
              Go to your profile
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className={btnSecondaryCls}
            >
              Log out
            </button>
          </div>
        </div>
      </div>
      </div>
    );
  }

  // status === 'error'
  return (
    <div className={pageCls}>
      <div className="mx-auto max-w-xl px-4 py-8">
        <div className={cardCls}>
        <h1 className="text-xl font-bold text-neutral-900 dark:text-white">
          Couldn&apos;t check your subscription
        </h1>
        <p className="mt-3 text-sm text-neutral-700 dark:text-neutral-300">
          Something went wrong while checking whether your organization is
          subscribed. Try again — if it keeps failing, check that the backend
          is running.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setRetryCount((c) => c + 1)}
            className={btnPrimaryCls}
          >
            Try again
          </button>
          <Link to="/profile" className={btnSecondaryCls}>
            Go to your profile
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className={btnSecondaryCls}
          >
            Log out
          </button>
        </div>
      </div>
    </div>
    </div>
  );
}
