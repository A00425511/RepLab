import { useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import { getCsrfToken } from '../services/authService';

// AddPlanPage — admin only. Lets a platform admin create, edit and delete
// the monthly / yearly subscription plans coaches pick from on /subscribe.
//
// /api/payment-plans/ is IsAdminOrReadOnly, so only a Profile with role
// 'admin' can create / edit / delete — athletes and coaches get 403.
// Fields: name, price, duration_days, billing_period.
// The billing-period toggle sets duration_days automatically:
// Monthly = 30 days, Yearly = 365 days.
//
// Deleting a plan is safe for orgs: Organization.subscription_plan is
// SET_NULL, so orgs on a deleted plan just lose their subscription (the
// gate then blocks them until they re-subscribe) — nothing else is deleted.
// Editing a plan's name/price does not affect orgs already subscribed to it.
//
// Needs the subscription-features backend changes: PaymentPlan.billing_period
// (migration 0006) + billing_period in PaymentPlanSerializer. If a plan
// saves but doesn't show under the right Monthly/Yearly tab on /subscribe,
// the serializer is missing billing_period.
const inputCls =
  'w-full rounded border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 dark:border-neutral-600 dark:bg-neutral-800 dark:text-white';
const labelCls =
  'mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300';
const btnPrimaryCls =
  'rounded bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-900 disabled:opacity-50 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400';
const btnSecondaryCls =
  'rounded border border-neutral-300 px-3 py-1.5 text-sm font-semibold text-neutral-700 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-200 dark:hover:bg-neutral-800';
const btnDangerCls =
  'rounded border border-red-600 px-3 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-50 dark:border-red-400 dark:text-red-300 dark:hover:bg-red-950';
const btnDangerSolidCls =
  'rounded bg-red-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-900 dark:bg-red-500 dark:text-neutral-950';
const toggleActiveCls =
  'rounded bg-purple-700 px-4 py-2 text-sm font-semibold text-white dark:bg-purple-500 dark:text-neutral-950';
const toggleIdleCls =
  'rounded border border-neutral-300 px-4 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-200 dark:hover:bg-neutral-800';

const DURATION_BY_PERIOD = { monthly: 30, yearly: 365 };

export default function AddPlanPage() {
  const [plans, setPlans] = useState([]);
  const [orgs, setOrgs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [billingPeriod, setBillingPeriod] = useState('monthly');
  // Which orgs this plan is offered to. Empty = offered to EVERY org.
  // An admin picks orgs here to offer a plan (e.g. a discounted plan) to
  // certain orgs only and hide it from the rest.
  const [visibleOrgIds, setVisibleOrgIds] = useState([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const loadPlans = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [planData, orgData] = await Promise.all([
        apiRequest('/api/payment-plans/'),
        apiRequest('/api/organizations/'),
      ]);
      setPlans(Array.isArray(planData) ? planData : planData?.results || []);
      setOrgs(Array.isArray(orgData) ? orgData : orgData?.results || []);
    } catch (err) {
      setLoadError(err.message || 'Could not load plans.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPlans();
  }, []);

  const resetForm = () => {
    setName('');
    setPrice('');
    setBillingPeriod('monthly');
    setVisibleOrgIds([]);
    setEditingId(null);
    setFormError('');
  };

  const startEdit = (plan) => {
    setEditingId(plan.id);
    setName(plan.name);
    setPrice(String(plan.price));
    setBillingPeriod(plan.billing_period || 'monthly');
    setVisibleOrgIds((plan.visible_to_organizations || []).map(String));
    setFormError('');
    setSuccess('');
    setDeleteConfirmId(null);
  };

  const toggleVisibleOrg = (orgId) => {
    const id = String(orgId);
    setVisibleOrgIds((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setSuccess('');

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Give the plan a name.');
      return;
    }
    const priceNum = Number(price);
    if (!price || Number.isNaN(priceNum) || priceNum < 0) {
      setFormError('Enter a valid price (0 or more).');
      return;
    }

    setSaving(true);
    try {
      const csrfToken = await getCsrfToken();
      const body = {
        name: trimmedName,
        price: priceNum.toFixed(2),
        duration_days: DURATION_BY_PERIOD[billingPeriod],
        billing_period: billingPeriod,
        // Empty list = offered to every org. The backend needs migration
        // 0007 (visible_to_organizations) for this to stick — if it isn't
        // applied yet, the field is silently ignored and the plan is
        // offered to everyone.
        visible_to_organizations: visibleOrgIds.map(Number),
      };
      if (editingId) {
        await apiRequest(`/api/payment-plans/${editingId}/`, {
          method: 'PATCH',
          body,
          csrfToken,
        });
        setSuccess(`Plan "${trimmedName}" updated.`);
      } else {
        await apiRequest('/api/payment-plans/', {
          method: 'POST',
          body,
          csrfToken,
        });
        setSuccess(
          `Plan "${trimmedName}" added (${billingPeriod === 'monthly' ? 'Monthly' : 'Yearly'}, $${priceNum.toFixed(2)}).`
        );
      }
      resetForm();
      await loadPlans();
    } catch (err) {
      setFormError(err.message || 'Could not save the plan.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (plan) => {
    if (deleteConfirmId !== plan.id) {
      setDeleteConfirmId(plan.id);
      return;
    }
    setDeletingId(plan.id);
    setFormError('');
    setSuccess('');
    try {
      const csrfToken = await getCsrfToken();
      await apiRequest(`/api/payment-plans/${plan.id}/`, {
        method: 'DELETE',
        csrfToken,
      });
      setSuccess(`Plan "${plan.name}" deleted.`);
      if (editingId === plan.id) resetForm();
      setDeleteConfirmId(null);
      await loadPlans();
    } catch (err) {
      setFormError(err.message || 'Could not delete the plan.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">
        Subscription plans
      </h1>
      <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">
        Add, edit and delete the monthly and yearly plans coaches subscribe
        their organization to. Coaches pick from these on the Subscribe page.
      </p>

      <form
        onSubmit={handleSubmit}
        className="mt-6 rounded border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900"
      >
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">
          {editingId ? 'Edit plan' : 'Add a plan'}
        </h2>

        <div className="mt-4">
          <label htmlFor="plan-name" className={labelCls}>
            Plan name
          </label>
          <input
            id="plan-name"
            type="text"
            className={inputCls}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Standard Monthly"
            maxLength={50}
            required
          />
        </div>

        <div className="mt-4">
          <label htmlFor="plan-price" className={labelCls}>
            Price ($)
          </label>
          <input
            id="plan-price"
            type="number"
            className={inputCls}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="e.g. 29.99"
            min="0"
            step="0.01"
            required
          />
        </div>

        <div className="mt-4">
          <span className={labelCls}>Billing period</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setBillingPeriod('monthly')}
              className={
                billingPeriod === 'monthly' ? toggleActiveCls : toggleIdleCls
              }
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingPeriod('yearly')}
              className={
                billingPeriod === 'yearly' ? toggleActiveCls : toggleIdleCls
              }
            >
              Yearly
            </button>
          </div>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
            {billingPeriod === 'monthly'
              ? 'Monthly — covers 30 days.'
              : 'Yearly — covers 365 days.'}
          </p>
        </div>

        <div className="mt-4">
          <span className={labelCls}>Offer this plan to</span>
          <p className="mb-2 text-sm text-neutral-600 dark:text-neutral-400">
            Leave all unchecked to offer it to every organization. Check
            specific ones to offer it only to them — other orgs won&apos;t see
            it (handy for discounted plans).
          </p>
          {orgs.length === 0 ? (
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              No organizations yet — this plan will be offered to every org
              once one exists.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {orgs.map((org) => {
                const checked = visibleOrgIds.includes(String(org.id));
                return (
                  <label
                    key={org.id}
                    className={`cursor-pointer rounded border px-3 py-1.5 text-sm font-medium ${
                      checked
                        ? 'border-purple-700 bg-purple-50 text-purple-900 dark:border-purple-400 dark:bg-purple-950 dark:text-purple-300'
                        : 'border-neutral-300 text-neutral-700 dark:border-neutral-600 dark:text-neutral-200'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={checked}
                      onChange={() => toggleVisibleOrg(org.id)}
                    />
                    {org.name}
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {formError && (
          <p className="mt-4 text-sm font-medium text-red-600 dark:text-red-400">
            {formError}
          </p>
        )}
        {success && (
          <p className="mt-4 text-sm font-medium text-green-700 dark:text-green-400">
            {success}
          </p>
        )}

        <div className="mt-6 flex flex-wrap gap-2">
          <button type="submit" disabled={saving} className={btnPrimaryCls}>
            {saving
              ? 'Saving…'
              : editingId
                ? 'Save changes'
                : 'Add plan'}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className={btnSecondaryCls}
            >
              Cancel edit
            </button>
          )}
        </div>
      </form>

      <h2 className="mt-8 text-lg font-semibold text-neutral-900 dark:text-white">
        Existing plans
      </h2>
      {loading && (
        <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">
          Loading plans…
        </p>
      )}
      {loadError && (
        <p className="mt-2 text-sm font-medium text-red-600 dark:text-red-400">
          {loadError}
        </p>
      )}
      {!loading && !loadError && plans.length === 0 && (
        <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">
          No plans yet. Add your first one above.
        </p>
      )}
      {!loading && plans.length > 0 && (
        <ul className="mt-3 divide-y divide-neutral-200 rounded border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
          {plans.map((plan) => {
            const allowed = plan.visible_to_organizations || [];
            const visibleNames =
              allowed.length === 0
                ? 'All organizations'
                : allowed
                    .map((id) => orgs.find((o) => String(o.id) === String(id))?.name)
                    .filter(Boolean)
                    .join(', ') || 'No organizations';
            return (
            <li
              key={plan.id}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
            >
              <div>
                <p className="text-sm font-semibold text-neutral-900 dark:text-white">
                  {plan.name}
                </p>
                <p className="text-sm text-neutral-600 dark:text-neutral-400">
                  {plan.billing_period === 'yearly' ? 'Yearly' : 'Monthly'} ·{' '}
                  {plan.duration_days} days · ${Number(plan.price).toFixed(2)}
                </p>
                <p className="text-sm text-neutral-600 dark:text-neutral-400">
                  Offered to: {visibleNames}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => startEdit(plan)}
                  className={btnSecondaryCls}
                >
                  Edit
                </button>
                {deleteConfirmId === plan.id ? (
                  <button
                    type="button"
                    onClick={() => handleDelete(plan)}
                    disabled={deletingId === plan.id}
                    className={btnDangerSolidCls}
                  >
                    {deletingId === plan.id
                      ? 'Deleting…'
                      : 'Confirm delete?'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleDelete(plan)}
                    className={btnDangerCls}
                  >
                    Delete
                  </button>
                )}
              </div>
            </li>
            );
          })}
        </ul>
      )}
      {plans.length > 0 && (
        <p className="mt-3 text-sm text-neutral-600 dark:text-neutral-400">
          Deleting a plan unsubscribes any organization on it — they will need
          to subscribe again. Editing a plan does not affect organizations
          already subscribed to it.
        </p>
      )}
    </div>
  );
}
