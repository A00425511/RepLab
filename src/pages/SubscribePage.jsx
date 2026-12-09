import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { apiRequest } from '../services/api';
import { getCsrfToken } from '../services/authService';
import AdminAthletePayments from '../components/AdminAthletePayments';

const inputCls =
  'w-full rounded border border-neutral-300 px-3 py-2 text-neutral-900 placeholder:text-neutral-400 focus:border-purple-700 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:focus:border-purple-400';

const btnPrimaryCls =
  'w-full rounded bg-purple-700 px-4 py-2 font-semibold text-white hover:bg-purple-900 disabled:opacity-50 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400';

const sectionCls =
  'mt-6 rounded border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900';

// Subscribe / Plan — org admins pick a plan (monthly or yearly) for one of
// their organizations, then go to checkout. Also where the admin sets the
// fixed athlete fee for the org and sees who has paid it.
// Route: /subscribe (coach/admin only). The nav calls it "Subscribe" until
// an org is subscribed, then "Plan" — same page, different state:
// - Not subscribed: pick a plan and subscribe (checkout).
// - Subscribed: a "Current plan" card on top, and the picker below becomes
//   "Change plan" — picking a different plan and checking out replaces the
//   org's plan (CheckoutPage PATCHes subscription_plan after payment).
// Plans can be offered to specific orgs only (admin sets this on the plan
// in /admin/plans via PaymentPlan.visible_to_organizations). A plan with no
// orgs picked is visible to every org. The picker only shows plans visible
// to the selected org — but the current plan always shows in its card, even
// if the admin has since hidden it from this org.
export default function SubscribePage() {
  const navigate = useNavigate();
  const { user, role, isLoading } = useAuth();
  const [plans, setPlans] = useState([]);
  const [orgs, setOrgs] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [period, setPeriod] = useState('monthly');
  const [orgId, setOrgId] = useState('');
  const [planId, setPlanId] = useState('');
  const [fee, setFee] = useState('');
  const [feeMsg, setFeeMsg] = useState('');
  const [feeError, setFeeError] = useState('');
  const [savingFee, setSavingFee] = useState(false);
  // Cancellation state.
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [cancelSuccess, setCancelSuccess] = useState('');
  // Organization rename state.
  const [orgNameInput, setOrgNameInput] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [renameMsg, setRenameMsg] = useState('');
  const [renameError, setRenameError] = useState('');
  // Create-organization state (brand-new coach with no org yet).
  const [newOrgName, setNewOrgName] = useState('');
  const [creatingOrg, setCreatingOrg] = useState(false);
  const [createOrgError, setCreateOrgError] = useState('');

  async function createOrg(e) {
    e.preventDefault();
    const trimmed = newOrgName.trim();
    if (!trimmed) {
      setCreateOrgError('Give your organization a name.');
      return;
    }
    setCreatingOrg(true);
    setCreateOrgError('');
    try {
      const csrfToken = await getCsrfToken();
      const created = await apiRequest('/api/organizations/', {
        method: 'POST',
        body: { name: trimmed },
        csrfToken,
      });
      setOrgs((prev) => [...prev, created]);
      setOrgId(String(created.id));
      setNewOrgName('');
      // Header shows "RepLab for {org}" — tell the layout to refetch.
      window.dispatchEvent(new Event('replab-org-updated'));
    } catch (err) {
      setCreateOrgError(err?.message || 'Could not create the organization. Try again.');
    } finally {
      setCreatingOrg(false);
    }
  }

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    Promise.all([
      apiRequest('/api/payment-plans/'),
      apiRequest('/api/organizations/'),
      apiRequest('/api/memberships/'),
      // The org's own payments — used to find this subscription's start
      // date for the pro-rata cancellation refund estimate.
      apiRequest('/api/payments/'),
    ])
      .then(([planData, orgData, memberData, paymentData]) => {
        if (cancelled) return;
        const planList = Array.isArray(planData) ? planData : planData.results || [];
        const orgList = Array.isArray(orgData) ? orgData : orgData.results || [];
        const memberList = Array.isArray(memberData) ? memberData : memberData.results || [];
        const paymentList = Array.isArray(paymentData) ? paymentData : paymentData.results || [];
        // Orgs this user owns, or actively coaches in.
        const coachOrgIds = new Set(
          memberList
            .filter((m) => m.user === user.pk && m.role_in_org === 'coach' && m.status === 'active')
            .map((m) => m.organization)
        );
        const mine = orgList.filter((o) => o.owner === user.pk || coachOrgIds.has(o.id));
        setPlans(planList);
        setOrgs(mine);
        setPayments(paymentList);
        // Auto-select: subscribed org first (so Plan opens on the current
        // plan), otherwise the first org. Without this, coaches with more
        // than one org landed on a blank "Subscribe" state.
        const preferred = mine.find((o) => o.subscription_plan) || mine[0];
        if (preferred) setOrgId(String(preferred.id));
      })
      .catch(() => {
        if (!cancelled) setLoadError('Could not load plans or organizations. Try reloading the page.');
      });
    return () => { cancelled = true; };
  }, [user]);

  // When the org changes, show that org's current athlete fee in the input,
  // and default the billing-period toggle to the org's current plan (if it
  // has one) so the picker opens on the right tab.
  // Deps are [orgId] only on purpose: the fee save updates `orgs`, and we do
  // NOT want that to wipe the save confirmation message.
  useEffect(() => {
    const selected = orgs.find((o) => String(o.id) === String(orgId));
    setFee(selected ? String(selected.athlete_fee ?? '') : '');
    setFeeMsg('');
    setFeeError('');
    setPlanId('');
    // Rename input follows the selected org.
    setOrgNameInput(selected ? selected.name : '');
    setRenameMsg('');
    setRenameError('');
    if (selected?.subscription_plan) {
      const current = plans.find((p) => String(p.id) === String(selected.subscription_plan));
      if (current?.billing_period) setPeriod(current.billing_period);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <p className="text-sm text-neutral-600 dark:text-neutral-300">Checking your session…</p>
      </div>
    );
  }
  if (role === 'athlete') {
    return <Navigate to="/unauthorized" replace />;
  }

  const selectedOrg = orgs.find((o) => String(o.id) === String(orgId));
  const currentPlan = selectedOrg?.subscription_plan
    ? plans.find((p) => String(p.id) === String(selectedOrg.subscription_plan))
    : null;
  const isSubscribed = Boolean(currentPlan);

  // Plans visible to the selected org: a plan with no orgs picked
  // (visible_to_organizations empty or missing) is offered to everyone;
  // otherwise only the orgs on its list see it.
  const visiblePlans = selectedOrg
    ? plans.filter((p) => {
        const allowed = p.visible_to_organizations;
        if (!allowed || allowed.length === 0) return true;
        return allowed.map(String).includes(String(selectedOrg.id));
      })
    : plans;
  const periodPlans = visiblePlans.filter((p) => (p.billing_period || 'monthly') === period);
  const selectedPlan = periodPlans.find((p) => String(p.id) === String(planId));
  const monthlyCount = visiblePlans.filter((p) => (p.billing_period || 'monthly') === 'monthly').length;
  const yearlyCount = visiblePlans.filter((p) => p.billing_period === 'yearly').length;
  const isCurrentPlanSelected = selectedPlan && currentPlan && selectedPlan.id === currentPlan.id;

  // Rename the organization. Owner only (org writes are owner-only) — the
  // header ("RepLab for {org}") updates via the 'replab-org-updated' event
  // the layout listens for, so the new name shows up right away.
  async function saveOrgName(e) {
    e.preventDefault();
    setRenameMsg('');
    setRenameError('');
    if (!selectedOrg) {
      setRenameError('Pick an organization first.');
      return;
    }
    const trimmed = orgNameInput.trim();
    if (!trimmed) {
      setRenameError('Give the organization a name.');
      return;
    }
    if (trimmed === selectedOrg.name) {
      setRenameMsg('That is already the organization name.');
      return;
    }
    setRenaming(true);
    try {
      const csrfToken = await getCsrfToken();
      await apiRequest(`/api/organizations/${selectedOrg.id}/`, {
        method: 'PATCH',
        body: { name: trimmed },
        csrfToken,
      });
      setOrgs((list) =>
        list.map((o) => (o.id === selectedOrg.id ? { ...o, name: trimmed } : o))
      );
      setRenameMsg(`Organization renamed to "${trimmed}".`);
      window.dispatchEvent(new Event('replab-org-updated'));
    } catch (err) {
      setRenameError(err?.message || 'Could not rename the organization. Only the organization owner can change it.');
    } finally {
      setRenaming(false);
    }
  }

  async function saveFee(e) {
    e.preventDefault();
    setFeeMsg('');
    setFeeError('');
    if (!selectedOrg) {
      setFeeError('Pick an organization first.');
      return;
    }
    const value = parseFloat(fee);
    if (Number.isNaN(value) || value < 0) {
      setFeeError('Enter a fee of $0 or more.');
      return;
    }
    setSavingFee(true);
    try {
      const csrfToken = await getCsrfToken();
      await apiRequest(`/api/organizations/${selectedOrg.id}/`, {
        method: 'PATCH',
        body: { athlete_fee: value },
        csrfToken,
      });
      setOrgs((list) =>
        list.map((o) =>
          o.id === selectedOrg.id ? { ...o, athlete_fee: String(value.toFixed(2)) } : o
        )
      );
      setFeeMsg(`Athlete fee set to $${value.toFixed(2)} for ${selectedOrg.name}. Athletes will pay this amount.`);
    } catch (err) {
      setFeeError(err?.message || 'Could not save the fee. Only the organization owner can change it.');
    } finally {
      setSavingFee(false);
    }
  }

  function goToCheckout() {
    if (!selectedOrg || !selectedPlan || isCurrentPlanSelected) return;
    navigate(`/checkout?plan=${selectedPlan.id}&org=${selectedOrg.id}`);
  }

  // --- Cancellation ---
  // RepLab cancellation policy (shown in the confirm dialog):
  // - Cancelling is immediate and cannot be reversed. The org loses access
  //   right away, and so do all its athletes. To get back in, subscribe again.
  // - Refunds are pro-rata on unused days. Cancel within the first 7 days
  //   of the subscription for a FULL refund. After that:
  //   refund = (days left in the billing period / total days) x plan price,
  //   rounded to the nearest cent.
  // - Refunds go back to the original payment method within 5–10 business
  //   days. Demo checkout moves no real money, so no real refund is issued.
  // - Athlete fees already collected are separate and are NOT refunded by
  //   cancelling the org plan.
  // - Questions: ag@insightsp.ca.
  //
  // The estimate below finds the latest completed payment for this org on
  // the current plan (its payment_date is the subscription's start date).
  // If no payment is found (e.g. the plan was attached in Django admin),
  // we show the formula without a dollar estimate.
  function refundEstimate() {
    if (!selectedOrg || !currentPlan) return null;
    const price = Number(currentPlan.price);
    const totalDays = Number(currentPlan.duration_days);
    if (!price || !totalDays) return null;
    const mine = payments
      .filter(
        (p) =>
          p.status === 'completed' &&
          Number(p.payment_plan) === Number(currentPlan.id) &&
          (p.organization == null || Number(p.organization) === Number(selectedOrg.id))
      )
      .sort((a, b) => new Date(b.payment_date) - new Date(a.payment_date));
    if (mine.length === 0) return { found: false };
    const start = new Date(mine[0].payment_date);
    const elapsedDays = Math.max(
      0,
      Math.floor((Date.now() - start.getTime()) / 86400000)
    );
    if (elapsedDays <= 7) {
      return { found: true, amount: price, fullRefund: true, elapsedDays };
    }
    const remainingDays = Math.max(0, totalDays - elapsedDays);
    const amount = Math.round((price * remainingDays) / totalDays * 100) / 100;
    return { found: true, amount, fullRefund: false, elapsedDays, remainingDays, totalDays };
  }

  const estimate = showCancelModal ? refundEstimate() : null;
  const isOwner = selectedOrg && user && selectedOrg.owner === user.pk;

  async function confirmCancel() {
    if (!selectedOrg) return;
    setCancelling(true);
    setCancelError('');
    try {
      const csrfToken = await getCsrfToken();
      // Cancelling = detaching the plan from the org. The gate then blocks
      // the org until it subscribes again. Payment records stay as history.
      await apiRequest(`/api/organizations/${selectedOrg.id}/`, {
        method: 'PATCH',
        body: { subscription_plan: null },
        csrfToken,
      });
      setOrgs((list) =>
        list.map((o) =>
          o.id === selectedOrg.id ? { ...o, subscription_plan: null } : o
        )
      );
      setShowCancelModal(false);
      setPlanId('');
      window.dispatchEvent(new Event('replab-org-updated'));
      setCancelSuccess(
        `Subscription cancelled for ${selectedOrg.name}. The organization no longer has access — subscribe again to get back in.`
      );
    } catch (err) {
      setCancelError(err?.message || 'Could not cancel the subscription. Only the organization owner can cancel it.');
    } finally {
      setCancelling(false);
    }
  }

  const toggleBtn = (active) =>
    `rounded px-4 py-2 text-sm font-semibold ${
      active
        ? 'bg-purple-700 text-white dark:bg-purple-500 dark:text-neutral-950'
        : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700'
    }`;

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <header>
        <h1 className="text-3xl font-bold text-purple-900 dark:text-white">
          {isSubscribed ? 'Your plan' : 'Subscribe'}
        </h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
          {isSubscribed
            ? 'Your organization is subscribed. See your current plan below, or switch to a different one.'
            : 'Pick a plan for your organization, then check out. Demo checkout — validation is real, but no money moves.'}
        </p>
      </header>

      {loadError && (
        <p role="alert" className="mt-4 rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {loadError}
        </p>
      )}

      {cancelSuccess && (
        <p role="status" className="mt-4 rounded bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-950 dark:text-green-300">
          {cancelSuccess}
        </p>
      )}

      {!loadError && orgs.length === 0 && (
        <section className={sectionCls}>
          <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">Create your organization</h2>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">
            You need an organization (team) before you can subscribe. Name it,
            create it, then pick a plan below.
          </p>
          <form onSubmit={createOrg} className="mt-4">
            <label htmlFor="new-org-name" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
              Organization name
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="new-org-name"
                type="text"
                className="w-64 max-w-full rounded border border-neutral-300 px-3 py-2 text-neutral-900 placeholder:text-neutral-400 focus:border-purple-700 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:focus:border-purple-400"
                placeholder="e.g. SMU Huskies"
                value={newOrgName}
                onChange={(e) => setNewOrgName(e.target.value)}
                maxLength={100}
              />
              <button
                type="submit"
                disabled={creatingOrg}
                className="rounded bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-900 disabled:opacity-50 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400"
              >
                {creatingOrg ? 'Creating…' : 'Create organization'}
              </button>
            </div>
            {createOrgError && (
              <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
                {createOrgError}
              </p>
            )}
          </form>
        </section>
      )}

      {orgs.length > 0 && (
        <>
          {/* Organization picker */}
          <section className={sectionCls}>
            <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">Organization</h2>
            {orgs.length === 1 ? (
              <p className="mt-2 text-sm text-neutral-700 dark:text-neutral-300">
                {isSubscribed ? 'Plan for ' : 'Subscribing for '}
                <strong>{orgs[0].name}</strong>
              </p>
            ) : (
              <div className="mt-3">
                <label htmlFor="sub-org" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
                  Organization
                </label>
                <select
                  id="sub-org"
                  value={orgId}
                  onChange={(e) => { setOrgId(e.target.value); setPlanId(''); }}
                  className={inputCls}
                >
                  <option value="">Choose an organization</option>
                  {orgs.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}{o.subscription_plan ? ' — subscribed' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Rename — owner only. The header ("RepLab for {org}") shows
                this name, so this is where it gets changed. */}
            {selectedOrg && isOwner && (
              <form onSubmit={saveOrgName} className="mt-4">
                <label htmlFor="org-name" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
                  Organization name
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="org-name"
                    type="text"
                    className="w-64 max-w-full rounded border border-neutral-300 px-3 py-2 text-neutral-900 focus:border-purple-700 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:focus:border-purple-400"
                    value={orgNameInput}
                    onChange={(e) => setOrgNameInput(e.target.value)}
                    maxLength={100}
                  />
                  <button
                    type="submit"
                    disabled={renaming}
                    className="rounded bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-900 disabled:opacity-50 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400"
                  >
                    {renaming ? 'Saving…' : 'Save name'}
                  </button>
                </div>
                {renameError && (
                  <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
                    {renameError}
                  </p>
                )}
                {renameMsg && (
                  <p role="status" className="mt-2 text-sm text-green-700 dark:text-green-300">
                    {renameMsg}
                  </p>
                )}
              </form>
            )}
          </section>

          {/* Current plan — only when the selected org is subscribed */}
          {selectedOrg && currentPlan && (
            <section className={sectionCls}>
              <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">Current plan</h2>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-neutral-900 dark:text-white">{currentPlan.name}</p>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400">
                    {currentPlan.billing_period === 'yearly' ? 'Yearly' : 'Monthly'} ·{' '}
                    {currentPlan.duration_days} days · Billed{' '}
                    {currentPlan.billing_period === 'yearly' ? 'yearly' : 'monthly'}
                  </p>
                </div>
                <p className="text-2xl font-extrabold text-purple-900 dark:text-purple-300">
                  ${currentPlan.price}
                </p>
              </div>
              <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">
                To change it, pick a different plan below and check out — the new plan replaces this one.
              </p>
              {isOwner ? (
                <button
                  type="button"
                  onClick={() => { setShowCancelModal(true); setCancelError(''); }}
                  className="mt-4 rounded border border-red-600 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 dark:border-red-400 dark:text-red-300 dark:hover:bg-red-950"
                >
                  Cancel subscription
                </button>
              ) : (
                <p className="mt-4 text-sm text-neutral-600 dark:text-neutral-400">
                  Only the organization owner can cancel the subscription.
                </p>
              )}
            </section>
          )}

          {/* Billing period + plans */}
          <section className={sectionCls}>
            <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">
              {isSubscribed ? 'Change plan' : 'Plan'}
            </h2>
            <div className="mt-3 flex gap-2" role="group" aria-label="Billing period">
              <button type="button" onClick={() => { setPeriod('monthly'); setPlanId(''); }} className={toggleBtn(period === 'monthly')}>
                Monthly{monthlyCount > 0 ? ` (${monthlyCount})` : ''}
              </button>
              <button type="button" onClick={() => { setPeriod('yearly'); setPlanId(''); }} className={toggleBtn(period === 'yearly')}>
                Yearly{yearlyCount > 0 ? ` (${yearlyCount})` : ''}
              </button>
            </div>

            {periodPlans.length === 0 ? (
              <p className="mt-4 text-sm text-neutral-600 dark:text-neutral-300">
                {period === 'yearly' ? 'No yearly plans offered to this organization.' : 'No monthly plans offered to this organization.'} Ask an admin about plans for this org, or try the other billing period.
              </p>
            ) : (
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {periodPlans.map((p) => {
                  const selected = String(p.id) === String(planId);
                  const isCurrent = currentPlan && p.id === currentPlan.id;
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => setPlanId(String(p.id))}
                        aria-pressed={selected}
                        className={`w-full rounded border p-4 text-left ${
                          selected
                            ? 'border-purple-700 bg-purple-50 ring-2 ring-purple-700 dark:border-purple-400 dark:bg-purple-950 dark:ring-purple-400'
                            : 'border-neutral-200 bg-white hover:border-purple-400 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-purple-500'
                        }`}
                      >
                        <span className="block font-semibold text-neutral-900 dark:text-white">
                          {p.name}
                          {isCurrent && (
                            <span className="ml-2 rounded-full bg-purple-100 px-2 py-0.5 text-xs font-medium text-purple-900 dark:bg-purple-950 dark:text-purple-300">
                              Current plan
                            </span>
                          )}
                        </span>
                        <span className="mt-1 block text-2xl font-extrabold text-purple-900 dark:text-purple-300">
                          ${p.price}
                          <span className="text-sm font-medium text-neutral-600 dark:text-neutral-300">
                            {' / '}{p.duration_days} days
                          </span>
                        </span>
                        <span className="mt-1 block text-xs text-neutral-500 dark:text-neutral-400">
                          {p.billing_period === 'yearly' ? 'Billed yearly' : 'Billed monthly'}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {selectedPlan && selectedOrg && !isCurrentPlanSelected && (
              <p className="mt-4 text-sm text-neutral-700 dark:text-neutral-300">
                {isSubscribed ? 'Switching ' : 'Subscribing '}
                <strong>{selectedOrg.name}</strong> to <strong>{selectedPlan.name}</strong> —{' '}
                <strong>${selectedPlan.price}</strong> ({selectedPlan.billing_period === 'yearly' ? 'yearly' : 'monthly'}).
              </p>
            )}
            {isCurrentPlanSelected && (
              <p className="mt-4 text-sm text-neutral-600 dark:text-neutral-300">
                You&apos;re already on this plan — pick a different one to switch.
              </p>
            )}

            <button
              type="button"
              onClick={goToCheckout}
              disabled={!selectedOrg || !selectedPlan || isCurrentPlanSelected}
              className={`${btnPrimaryCls} mt-4`}
            >
              {isCurrentPlanSelected
                ? 'Current plan'
                : selectedPlan
                  ? `${isSubscribed ? 'Switch plan' : 'Subscribe'} — $${selectedPlan.price} (demo)`
                  : isSubscribed
                    ? 'Switch plan'
                    : 'Subscribe'}
            </button>
          </section>

          {/* Athlete fee */}
          {selectedOrg && (
            <section className={sectionCls}>
              <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">Athlete fee</h2>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
                Fixed amount each athlete in {selectedOrg.name} pays you through the site. Set it once — athletes see it on their pay page.
              </p>
              <form onSubmit={saveFee} className="mt-3 flex flex-wrap items-end gap-3">
                <div>
                  <label htmlFor="athlete-fee" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
                    Fee per athlete ($)
                  </label>
                  <input
                    id="athlete-fee"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={fee}
                    onChange={(e) => setFee(e.target.value)}
                    className="w-40 rounded border border-neutral-300 px-3 py-2 text-neutral-900 focus:border-purple-700 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:focus:border-purple-400"
                    placeholder="0.00"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingFee}
                  className="rounded bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-900 disabled:opacity-50 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400"
                >
                  {savingFee ? 'Saving…' : 'Save fee'}
                </button>
              </form>
              {feeError && (
                <p role="alert" className="mt-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
                  {feeError}
                </p>
              )}
              {feeMsg && (
                <p role="status" className="mt-3 rounded bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-950 dark:text-green-300">
                  {feeMsg}
                </p>
              )}
              <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
                Only the organization owner can change the fee. Current fee: ${parseFloat(selectedOrg.athlete_fee || 0).toFixed(2)}.
              </p>
            </section>
          )}

          {/* Who has paid the athlete fee */}
          {selectedOrg && (
            <AdminAthletePayments organizationId={selectedOrg.id} organizationName={selectedOrg.name} />
          )}
        </>
      )}

      {/* Cancel subscription confirmation */}
      {showCancelModal && selectedOrg && currentPlan && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-title"
        >
          <div className="w-full max-w-lg rounded border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900">
            <h2 id="cancel-title" className="text-xl font-bold text-neutral-900 dark:text-white">
              Cancel subscription?
            </h2>
            <p className="mt-3 text-sm font-semibold text-red-700 dark:text-red-300">
              This cannot be reversed.
            </p>
            <p className="mt-2 text-sm text-neutral-700 dark:text-neutral-300">
              Cancelling ends <strong>{selectedOrg.name}&apos;s {currentPlan.name}</strong> plan
              immediately. The organization — and all its athletes — lose access
              to RepLab right away. To get back in, you&apos;ll need to subscribe again.
            </p>

            <h3 className="mt-4 text-sm font-semibold text-neutral-900 dark:text-white">
              Refund — pro-rata on unused days
            </h3>
            <p className="mt-1 text-sm text-neutral-700 dark:text-neutral-300">
              Cancel within the first 7 days of your subscription for a full refund.
              After that, your refund is (days left in your billing period ÷ total
              days) × plan price.
            </p>
            {estimate && estimate.found && (
              <p className="mt-2 rounded bg-purple-50 px-3 py-2 text-sm text-purple-900 dark:bg-purple-950 dark:text-purple-300">
                {estimate.fullRefund ? (
                  <>
                    You&apos;re within the first 7 days — estimated refund:{' '}
                    <strong>${estimate.amount.toFixed(2)}</strong> (full refund).
                  </>
                ) : (
                  <>
                    Estimated refund: <strong>${estimate.amount.toFixed(2)}</strong>{' '}
                    ({estimate.remainingDays} of {estimate.totalDays} days unused).
                  </>
                )}
              </p>
            )}
            {estimate && !estimate.found && (
              <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
                We couldn&apos;t find the original payment for this subscription, so we
                can&apos;t estimate the refund here — contact ag@insightsp.ca and
                they&apos;ll work it out from your billing record.
              </p>
            )}
            <p className="mt-2 text-sm text-neutral-700 dark:text-neutral-300">
              Refunds go back to the original payment method within 5–10 business
              days. Athlete fees already collected are separate and are not refunded
              by cancelling the org plan. Demo checkout moves no real money, so no
              real refund is issued.
            </p>
            <p className="mt-2 text-sm text-neutral-700 dark:text-neutral-300">
              Questions? Contact{' '}
              <a
                href="mailto:ag@insightsp.ca"
                className="font-medium text-purple-700 hover:underline dark:text-purple-400"
              >
                ag@insightsp.ca
              </a>
              .
            </p>

            {cancelError && (
              <p role="alert" className="mt-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
                {cancelError}
              </p>
            )}

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={confirmCancel}
                disabled={cancelling}
                className="rounded bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-900 disabled:opacity-50 dark:bg-red-500 dark:text-neutral-950"
              >
                {cancelling ? 'Cancelling…' : 'Yes, cancel subscription'}
              </button>
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                disabled={cancelling}
                className="rounded border border-neutral-300 px-4 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-600 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                Keep my plan
              </button>
            </div>
          </div>
        </div>
      )}

      <p className="mt-6">
        <Link to="/dashboard" className="text-sm font-medium text-purple-700 hover:underline dark:text-purple-400">
          ← Back to Dashboard
        </Link>
      </p>
    </main>
  );
}
