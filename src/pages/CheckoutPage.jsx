import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../services/api';
import { getCsrfToken } from '../services/authService';
import { buildCheckoutPayload, submitCheckout } from '../services/checkoutService.js';
import {
  cardTypeLabel,
  detectCardType,
  validateCheckoutForm,
} from '../utils/checkoutValidation';

const EMPTY_FORM = {
  fullName: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  province: '',
  country: 'CA',
  postal: '',
  planId: '',
  cardholderName: '',
  cardNumber: '',
  expiry: '',
  cvv: '',
};

// Brand mark for the detected card type — shows inside the card number
// field as you type. Simple inline marks (no external images).
function CardBrandLogo({ type }) {
  if (type === 'visa') {
    return (
      <span className="select-none text-lg font-black italic leading-none tracking-tight" style={{ color: '#1A1F71' }}>
        VISA
      </span>
    );
  }
  if (type === 'mastercard') {
    return (
      <svg width="34" height="20" viewBox="0 0 34 20" aria-label="Mastercard">
        <circle cx="12" cy="10" r="9" fill="#EB001B" />
        <circle cx="22" cy="10" r="9" fill="#F79E1B" fillOpacity="0.85" />
      </svg>
    );
  }
  if (type === 'amex') {
    return (
      <span className="rounded bg-[#2E77BC] px-1.5 py-0.5 text-xs font-black leading-none tracking-wide text-white">
        AMEX
      </span>
    );
  }
  return null;
}

// Checkout — validation + demo authorization only. No real money moves.
// The full card number + CVV are validated in the browser and never leave it.
// Only safe card metadata goes to /api/checkout/ (atomic + idempotent —
// a retry with the same details reuses its request ID and cannot double-pay).
//
// Subscription flow: SubscribePage links here as /checkout?plan=<planId>&org=<orgId>.
// The plan is preselected, and after the payment succeeds the plan is attached
// to the org (PATCH /api/organizations/<orgId>/ {subscription_plan}).
// If that attach fails, the payment still counts — the success screen warns.
export default function CheckoutPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryPlanId = searchParams.get('plan');
  const queryOrgId = searchParams.get('org');

  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [plans, setPlans] = useState([]);
  const [plansError, setPlansError] = useState('');
  const [orgInfo, setOrgInfo] = useState(null); // { id, name } when ?org is present
  const [orgError, setOrgError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [done, setDone] = useState(null); // { planName, amount, lastFour, cardType, orgName, attachWarning }
  const inFlight = useRef(false);
  // Keep request IDs for safe payloads during this page session, never PAN/CVV.
  const requestIds = useRef(new Map());

  const cardType = detectCardType(form.cardNumber);
  const selectedPlan = plans.find((p) => String(p.id) === String(form.planId));

  useEffect(() => {
    let cancelled = false;
    apiRequest('/api/payment-plans/')
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data) ? data : data.results || [];
        setPlans(list);
        // Preselect the plan SubscribePage sent (?plan=...).
        if (queryPlanId && list.some((p) => String(p.id) === String(queryPlanId))) {
          setForm((f) => ({ ...f, planId: queryPlanId }));
        } else if (queryPlanId) {
          setPlansError('That plan was not found — pick one below.');
        }
      })
      .catch(() => {
        if (!cancelled) setPlansError('Could not load plans. Try reloading the page.');
      });
    return () => { cancelled = true; };
    // Runs once on mount; the query params come from the Subscribe link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load the org name for the "Subscribing <org> to <plan>" note.
  useEffect(() => {
    if (!queryOrgId) return;
    let cancelled = false;
    apiRequest(`/api/organizations/${queryOrgId}/`)
      .then((org) => {
        if (!cancelled) setOrgInfo({ id: org.id, name: org.name });
      })
      .catch(() => {
        if (!cancelled) setOrgError('Could not load the organization — the payment will still go through, but the plan may not attach automatically.');
      });
    return () => { cancelled = true; };
  }, [queryOrgId]);

  function setField(name, value) {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  }

  // Auto-format expiry as MM/YYYY while typing.
  function onExpiryChange(value) {
    const digits = value.replace(/\D/g, '').slice(0, 6);
    let out = digits;
    if (digits.length > 2) out = digits.slice(0, 2) + '/' + digits.slice(2);
    setField('expiry', out);
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (inFlight.current) return;
    setSubmitError('');
    const errs = validateCheckoutForm(form);
    if (!selectedPlan) errs.planId = 'Choose an available plan.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    inFlight.current = true;
    setSubmitting(true);
    try {
      // Atomic + idempotent checkout (S3-T05): a retry of the same safe
      // payload reuses its request ID, so it can never create a second
      // payment. A different payload is a new purchase. This map lives
      // only for this page session.
      const fingerprint = JSON.stringify(buildCheckoutPayload(form, null));
      if (!requestIds.current.has(fingerprint)) {
        requestIds.current.set(fingerprint, crypto.randomUUID());
      }
      const result = await submitCheckout(form, requestIds.current.get(fingerprint));
      if (result?.demo !== true || result.status !== 'completed' || !result.payment_id ||
          typeof result.plan_name !== 'string' || typeof result.amount !== 'string' ||
          !['visa', 'mastercard', 'amex'].includes(result.card_type) ||
          !/^[0-9]{4}$/.test(result.last_four)) {
        throw new Error('Checkout confirmation was incomplete. Retry the same details.');
      }

      // If this checkout came from Subscribe (?org=...), attach the plan
      // to the org. A failure here does NOT undo the payment — warn instead.
      let attachWarning = '';
      if (queryOrgId) {
        try {
          const csrfToken = await getCsrfToken();
          await apiRequest(`/api/organizations/${queryOrgId}/`, {
            method: 'PATCH',
            body: { subscription_plan: selectedPlan.id },
            csrfToken,
          });
        } catch (err) {
          attachWarning = `Payment went through, but the plan was not attached to the organization (${err?.message || 'check that you own the organization and try attaching it from the Subscribe page'}).`;
        }
      }

      // Nav flips Subscribe -> Plan without a reload.
      window.dispatchEvent(new Event('replab-org-updated'));
      setDone({
        planName: result.plan_name,
        amount: result.amount,
        lastFour: result.last_four,
        cardType: result.card_type,
        orgName: orgInfo ? orgInfo.name : null,
        attachWarning,
      });
      requestIds.current.clear();
    } catch (error) {
      // Avoid displaying arbitrary server content or sensitive request data.
      const status = error?.status;
      if (status === 401 || status === 403) setSubmitError('Session or security token expired. Sign in again if needed.');
      else if (status === 400) setSubmitError('Checkout details or selected plan were rejected. Verify the form and try again.');
      else if (status === 409) setSubmitError('This request conflicts with an earlier checkout. Check your payment history before starting another purchase.');
      else setSubmitError(error?.message || 'Checkout could not be confirmed. Retry the same details before changing the form.');
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  const input =
    'w-full rounded border border-neutral-300 px-3 py-2 text-neutral-900 placeholder:text-neutral-400 focus:border-purple-700 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:focus:border-purple-400';
  const label = 'mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300';
  const err = 'text-sm text-red-600 dark:text-red-400';

  if (done) {
    return (
      <div className="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-white">
      <div className="mx-auto max-w-xl px-4 py-8">
        <h1 className="text-2xl font-bold text-purple-900 dark:text-white">You&apos;re all set (demo)</h1>
        <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">
          Demo authorization only — no real payment was processed.
        </p>
        <div className="mt-4 rounded border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          {done.orgName && (
            <p className="text-neutral-900 dark:text-white"><strong>Subscribed:</strong> {done.orgName} → {done.planName}</p>
          )}
          {!done.orgName && <p className="text-neutral-900 dark:text-white"><strong>Plan:</strong> {done.planName}</p>}
          <p className="text-neutral-900 dark:text-white"><strong>Amount:</strong> ${done.amount}</p>
          <p className="text-neutral-900 dark:text-white"><strong>Card:</strong> {cardTypeLabel(done.cardType)} •••• {done.lastFour}</p>
          <p className="text-neutral-900 dark:text-white"><strong>Status:</strong> completed</p>
        </div>
        {done.attachWarning && (
          <p role="alert" className="mt-4 rounded bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-300">
            {done.attachWarning}
          </p>
        )}
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          className="mt-4 rounded bg-purple-700 px-4 py-2 font-semibold text-white hover:bg-purple-900 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400"
        >
          Back to dashboard
        </button>
      </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-white">
    <div className="mx-auto max-w-xl px-4 py-8">
      <button type="button" onClick={() => navigate('/dashboard')} className="text-sm font-medium text-purple-700 hover:underline dark:text-purple-400">
        ← Back to dashboard
      </button>
      <h1 className="mt-2 text-2xl font-bold text-purple-900 dark:text-white">Checkout</h1>
      <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
        Demo checkout — validation is real, but no money moves.
      </p>
      {queryOrgId && selectedPlan && (
        <p className="mt-3 rounded bg-purple-50 px-3 py-2 text-sm text-purple-900 dark:bg-purple-950 dark:text-purple-300">
          Subscribing {orgInfo ? orgInfo.name : 'your organization'} to {selectedPlan.name} — ${selectedPlan.price}.
        </p>
      )}
      {orgError && <p className={err}>{orgError}</p>}

      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-5">
        <div>
          <label className={label} htmlFor="planId">Plan</label>
          <select
            id="planId" value={form.planId}
            onChange={(e) => setField('planId', e.target.value)}
            className={input}
          >
            <option value="">Choose a plan</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — ${p.price} / {p.duration_days} days{p.billing_period ? ` (${p.billing_period})` : ''}
              </option>
            ))}
          </select>
          {errors.planId && <p className={err}>{errors.planId}</p>}
          {plansError && <p className={err}>{plansError}</p>}
          {selectedPlan && (
            <p className="text-sm text-neutral-600 dark:text-neutral-300">Total due today: ${selectedPlan.price}</p>
          )}
        </div>

        <fieldset className="space-y-3">
          <legend className="font-semibold text-neutral-900 dark:text-white">Contact</legend>
          <div>
            <label className={label} htmlFor="fullName">Full name</label>
            <input id="fullName" value={form.fullName} onChange={(e) => setField('fullName', e.target.value)} className={input} />
            {errors.fullName && <p className={err}>{errors.fullName}</p>}
          </div>
          <div>
            <label className={label} htmlFor="email">Email</label>
            <input id="email" type="email" value={form.email} onChange={(e) => setField('email', e.target.value)} className={input} />
            {errors.email && <p className={err}>{errors.email}</p>}
          </div>
          <div>
            <label className={label} htmlFor="phone">Phone</label>
            <input id="phone" value={form.phone} onChange={(e) => setField('phone', e.target.value)} className={input} placeholder="555-123-4567" />
            {errors.phone && <p className={err}>{errors.phone}</p>}
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="font-semibold text-neutral-900 dark:text-white">Billing address</legend>
          <div>
            <label className={label} htmlFor="address">Street address</label>
            <input id="address" value={form.address} onChange={(e) => setField('address', e.target.value)} className={input} />
            {errors.address && <p className={err}>{errors.address}</p>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label} htmlFor="city">City</label>
              <input id="city" value={form.city} onChange={(e) => setField('city', e.target.value)} className={input} />
              {errors.city && <p className={err}>{errors.city}</p>}
            </div>
            <div>
              <label className={label} htmlFor="province">{form.country === 'CA' ? 'Province' : 'State'}</label>
              <input id="province" value={form.province} onChange={(e) => setField('province', e.target.value)} className={input} />
              {errors.province && <p className={err}>{errors.province}</p>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label} htmlFor="country">Country</label>
              <select id="country" value={form.country} onChange={(e) => setField('country', e.target.value)} className={input}>
                <option value="CA">Canada</option>
                <option value="US">United States</option>
              </select>
              {errors.country && <p className={err}>{errors.country}</p>}
            </div>
            <div>
              <label className={label} htmlFor="postal">{form.country === 'CA' ? 'Postal code' : 'ZIP code'}</label>
              <input id="postal" value={form.postal} onChange={(e) => setField('postal', e.target.value)} className={input} placeholder={form.country === 'CA' ? 'A1A 1A1' : '12345'} />
              {errors.postal && <p className={err}>{errors.postal}</p>}
            </div>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="font-semibold text-neutral-900 dark:text-white">Payment</legend>
          <div>
            <label className={label} htmlFor="cardholderName">Cardholder name</label>
            <input id="cardholderName" value={form.cardholderName} onChange={(e) => setField('cardholderName', e.target.value)} className={input} />
            {errors.cardholderName && <p className={err}>{errors.cardholderName}</p>}
          </div>
          <div>
            <label className={label} htmlFor="cardNumber">Card number</label>
            <div className="relative">
              <input
                id="cardNumber" inputMode="numeric" value={form.cardNumber}
                onChange={(e) => setField('cardNumber', e.target.value)}
                className="w-full rounded border border-neutral-300 py-2 pl-3 pr-14 text-neutral-900 placeholder:text-neutral-400 focus:border-purple-700 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:focus:border-purple-400"
                placeholder="4242 4242 4242 4242"
              />
              {cardType && (
                <span className="pointer-events-none absolute right-3 top-1/2 flex -translate-y-1/2 items-center">
                  <CardBrandLogo type={cardType} />
                </span>
              )}
            </div>
            {cardType && <p className="text-sm text-neutral-600 dark:text-neutral-300">Detected: {cardTypeLabel(cardType)}</p>}
            {errors.cardNumber && <p className={err}>{errors.cardNumber}</p>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label} htmlFor="expiry">Expiry (MM/YYYY)</label>
              <input id="expiry" inputMode="numeric" value={form.expiry} onChange={(e) => onExpiryChange(e.target.value)} className={input} placeholder="12/2028" />
              {errors.expiry && <p className={err}>{errors.expiry}</p>}
            </div>
            <div>
              <label className={label} htmlFor="cvv">CVV</label>
              <input id="cvv" inputMode="numeric" value={form.cvv} onChange={(e) => setField('cvv', e.target.value)} className={input} placeholder={cardType === 'amex' ? '1234' : '123'} />
              {errors.cvv && <p className={err}>{errors.cvv}</p>}
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Validated only — never sent or stored.</p>
            </div>
          </div>
        </fieldset>

        {submitError && <p className={err}>{submitError}</p>}

        <button
          type="submit" disabled={submitting}
          className="w-full rounded bg-purple-700 px-4 py-2 font-semibold text-white hover:bg-purple-900 disabled:opacity-50 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400"
        >
          {submitting ? 'Processing…' : selectedPlan ? `Pay $${selectedPlan.price} (demo)` : 'Pay (demo)'}
        </button>
      </form>
    </div>
    </div>
  );
}
