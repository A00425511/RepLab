import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { apiRequest } from '../services/api';
import { getCsrfToken } from '../services/authService';
import {
  cardTypeLabel,
  detectCardType,
  validateCardNumber,
  validateCvv,
  validateEmail,
  validateExpiry,
  validateName,
  validatePhone,
  validatePostal,
  validateRequired,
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
  cardholderName: '',
  cardNumber: '',
  expiry: '',
  cvv: '',
};

// Same inline brand marks as CheckoutPage (no external images).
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

// Same field rules as CheckoutPage, minus the plan picker (there is no plan
// here — the amount is the org's fixed athlete fee). Full card number + CVV
// are validated in the browser and never leave it.
function validatePayForm(form) {
  const errors = {};
  const cardType = detectCardType(form.cardNumber);

  const nameErr = validateName(form.fullName, 'Full name');
  if (nameErr) errors.fullName = nameErr;
  const emailErr = validateEmail(form.email);
  if (emailErr) errors.email = emailErr;
  const phoneErr = validatePhone(form.phone);
  if (phoneErr) errors.phone = phoneErr;

  const addrErr = validateRequired(form.address, 'Street address');
  if (addrErr) errors.address = addrErr;
  const cityErr = validateName(form.city, 'City');
  if (cityErr) errors.city = cityErr;
  const provErr = validateName(form.province, form.country === 'CA' ? 'Province' : 'State');
  if (provErr) errors.province = provErr;
  if (!form.country) errors.country = 'Country is required.';
  const postalErr = form.country ? validatePostal(form.postal, form.country) : null;
  if (postalErr) errors.postal = postalErr;

  const holderErr = validateName(form.cardholderName, 'Cardholder name');
  if (holderErr) errors.cardholderName = holderErr;
  const numErr = validateCardNumber(form.cardNumber);
  if (numErr) errors.cardNumber = numErr;
  const expErr = validateExpiry(form.expiry);
  if (expErr) errors.expiry = expErr;
  const cvvErr = validateCvv(form.cvv, cardType);
  if (cvvErr) errors.cvv = cvvErr;

  return errors;
}

// PayAdmin — an athlete pays their org admin the fixed athlete fee set on
// the Subscribe page. One-time payment, or recurring (pre-authorized monthly,
// demo only — no actual monthly charge happens). Demo authorization only,
// no real money moves.
// Route: /pay-admin (athlete only). Put it in App.jsx inside the athlete
// RoleRoute group, inside DashboardLayout.
export default function PayAdminPage() {
  const navigate = useNavigate();
  const { user, role, isLoading } = useAuth();
  const [org, setOrg] = useState(null);
  const [noOrg, setNoOrg] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [paymentType, setPaymentType] = useState('one_time'); // 'one_time' | 'recurring'
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [done, setDone] = useState(null); // { amount, lastFour, cardType, paymentType, orgName }

  const cardType = detectCardType(form.cardNumber);
  const fee = org ? parseFloat(org.athlete_fee || 0) : 0;

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    apiRequest('/api/memberships/')
      .then((data) => {
        if (cancelled) return null;
        const list = Array.isArray(data) ? data : data.results || [];
        const mine = list.find(
          (m) => m.user === user.pk && m.status === 'active' && m.role_in_org === 'athlete'
        );
        if (!mine) {
          setNoOrg(true);
          return null;
        }
        return apiRequest(`/api/organizations/${mine.organization}/`);
      })
      .then((orgData) => {
        if (!cancelled && orgData) setOrg(orgData);
      })
      .catch(() => {
        if (!cancelled) setLoadError('Could not load your organization. Try reloading the page.');
      });
    return () => { cancelled = true; };
  }, [user]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8">
        <p className="text-sm text-neutral-600 dark:text-neutral-300">Checking your session…</p>
      </div>
    );
  }
  if (role !== 'athlete') {
    return <Navigate to="/unauthorized" replace />;
  }

  function setField(name, value) {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  }

  function onExpiryChange(value) {
    const digits = value.replace(/\D/g, '').slice(0, 6);
    let out = digits;
    if (digits.length > 2) out = digits.slice(0, 2) + '/' + digits.slice(2);
    setField('expiry', out);
  }

  async function onSubmit(e) {
    e.preventDefault();
    setSubmitError('');
    if (!org || fee <= 0) return;
    const errs = validatePayForm(form);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      const csrfToken = await getCsrfToken();
      const digits = form.cardNumber.replace(/\D/g, '');
      const [expMonth, expYear] = form.expiry.split('/');

      // 1. Save the payment method (last four only — never the full number).
      const method = await apiRequest('/api/payment-methods/', {
        method: 'POST',
        body: {
          card_type: cardType,
          last_four: digits.slice(-4),
          expiry_month: parseInt(expMonth, 10),
          expiry_year: parseInt(expYear, 10),
          cardholder_name: form.cardholderName.trim(),
        },
        csrfToken,
      });

      // 2. Record the payment to the org admin (demo authorization).
      await apiRequest('/api/payments/', {
        method: 'POST',
        body: {
          payment_method: method.id,
          payment_plan: null,
          amount: fee.toFixed(2),
          status: 'completed',
          recipient: org.owner,
          organization: org.id,
          payment_type: paymentType,
        },
        csrfToken,
      });

      setDone({
        amount: fee.toFixed(2),
        lastFour: digits.slice(-4),
        cardType,
        paymentType,
        orgName: org.name,
      });
    } catch (err) {
      setSubmitError(err?.message || 'Payment failed. Check the form and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const input =
    'w-full rounded border border-neutral-300 px-3 py-2 text-neutral-900 placeholder:text-neutral-400 focus:border-purple-700 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:focus:border-purple-400';
  const label = 'mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300';
  const err = 'text-sm text-red-600 dark:text-red-400';

  if (done) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8">
        <h1 className="text-2xl font-bold text-purple-900 dark:text-white">Payment sent (demo)</h1>
        <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">
          Demo authorization only — no real payment was processed.
        </p>
        <div className="mt-4 rounded border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <p className="text-neutral-900 dark:text-white"><strong>Paid to:</strong> {done.orgName} (your admin)</p>
          <p className="text-neutral-900 dark:text-white"><strong>Amount:</strong> ${done.amount}</p>
          <p className="text-neutral-900 dark:text-white">
            <strong>Type:</strong>{' '}
            {done.paymentType === 'recurring' ? 'Monthly recurring (pre-authorized)' : 'One-time payment'}
          </p>
          <p className="text-neutral-900 dark:text-white"><strong>Card:</strong> {cardTypeLabel(done.cardType)} •••• {done.lastFour}</p>
          <p className="text-neutral-900 dark:text-white"><strong>Status:</strong> completed</p>
        </div>
        {done.paymentType === 'recurring' && (
          <p className="mt-4 rounded bg-purple-50 px-3 py-2 text-sm text-purple-900 dark:bg-purple-950 dark:text-purple-300">
            Pre-authorized monthly (demo) — no actual monthly charge will happen. This just records that you agreed to pay ${done.amount} each month.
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
    );
  }

  const typeBtn = (active) =>
    `flex-1 rounded border px-4 py-3 text-left ${
      active
        ? 'border-purple-700 bg-purple-50 ring-2 ring-purple-700 dark:border-purple-400 dark:bg-purple-950 dark:ring-purple-400'
        : 'border-neutral-200 bg-white hover:border-purple-400 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-purple-500'
    }`;

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <button type="button" onClick={() => navigate('/dashboard')} className="text-sm font-medium text-purple-700 hover:underline dark:text-purple-400">
        ← Back to dashboard
      </button>
      <h1 className="mt-2 text-2xl font-bold text-purple-900 dark:text-white">Pay your admin</h1>
      <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
        Demo payment — validation is real, but no money moves.
      </p>

      {loadError && (
        <p role="alert" className="mt-4 rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {loadError}
        </p>
      )}

      {noOrg && (
        <p className="mt-4 rounded border border-neutral-200 bg-white p-4 text-sm text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
          You&apos;re not in an organization yet. Once a coach adds you to a team, your admin&apos;s fee will show up here.
        </p>
      )}

      {org && fee <= 0 && (
        <p className="mt-4 rounded border border-neutral-200 bg-white p-4 text-sm text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
          No fee set by your admin yet. Check back once {org.name} sets one.
        </p>
      )}

      {org && fee > 0 && (
        <>
          {/* Fixed fee, front and center */}
          <div className="mt-4 rounded border border-purple-700 bg-purple-50 p-4 text-center dark:border-purple-400 dark:bg-purple-950">
            <p className="text-sm font-medium text-purple-900 dark:text-purple-300">
              Your fee for {org.name}
            </p>
            <p className="mt-1 text-4xl font-extrabold tracking-tight text-purple-900 dark:text-white">
              ${fee.toFixed(2)}
            </p>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
              Payable to your organization&apos;s admin
            </p>
          </div>

          <form onSubmit={onSubmit} noValidate className="mt-6 space-y-5">
            {/* One-time vs recurring */}
            <div>
              <span className={label}>How do you want to pay?</span>
              <div className="flex gap-3" role="radiogroup" aria-label="Payment type">
                <button
                  type="button"
                  role="radio"
                  aria-checked={paymentType === 'one_time'}
                  onClick={() => setPaymentType('one_time')}
                  className={typeBtn(paymentType === 'one_time')}
                >
                  <span className="block font-semibold text-neutral-900 dark:text-white">One-time payment</span>
                  <span className="mt-0.5 block text-sm text-neutral-600 dark:text-neutral-300">
                    Pay ${fee.toFixed(2)} once, right now.
                  </span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={paymentType === 'recurring'}
                  onClick={() => setPaymentType('recurring')}
                  className={typeBtn(paymentType === 'recurring')}
                >
                  <span className="block font-semibold text-neutral-900 dark:text-white">Monthly recurring</span>
                  <span className="mt-0.5 block text-sm text-neutral-600 dark:text-neutral-300">
                    Pre-authorize ${fee.toFixed(2)} every month (demo — no real monthly charge).
                  </span>
                </button>
              </div>
            </div>

            <fieldset className="space-y-3">
              <legend className="font-semibold text-neutral-900 dark:text-white">Contact</legend>
              <div>
                <label className={label} htmlFor="pay-fullName">Full name</label>
                <input id="pay-fullName" value={form.fullName} onChange={(e) => setField('fullName', e.target.value)} className={input} />
                {errors.fullName && <p className={err}>{errors.fullName}</p>}
              </div>
              <div>
                <label className={label} htmlFor="pay-email">Email</label>
                <input id="pay-email" type="email" value={form.email} onChange={(e) => setField('email', e.target.value)} className={input} />
                {errors.email && <p className={err}>{errors.email}</p>}
              </div>
              <div>
                <label className={label} htmlFor="pay-phone">Phone</label>
                <input id="pay-phone" value={form.phone} onChange={(e) => setField('phone', e.target.value)} className={input} placeholder="555-123-4567" />
                {errors.phone && <p className={err}>{errors.phone}</p>}
              </div>
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="font-semibold text-neutral-900 dark:text-white">Billing address</legend>
              <div>
                <label className={label} htmlFor="pay-address">Street address</label>
                <input id="pay-address" value={form.address} onChange={(e) => setField('address', e.target.value)} className={input} />
                {errors.address && <p className={err}>{errors.address}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={label} htmlFor="pay-city">City</label>
                  <input id="pay-city" value={form.city} onChange={(e) => setField('city', e.target.value)} className={input} />
                  {errors.city && <p className={err}>{errors.city}</p>}
                </div>
                <div>
                  <label className={label} htmlFor="pay-province">{form.country === 'CA' ? 'Province' : 'State'}</label>
                  <input id="pay-province" value={form.province} onChange={(e) => setField('province', e.target.value)} className={input} />
                  {errors.province && <p className={err}>{errors.province}</p>}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={label} htmlFor="pay-country">Country</label>
                  <select id="pay-country" value={form.country} onChange={(e) => setField('country', e.target.value)} className={input}>
                    <option value="CA">Canada</option>
                    <option value="US">United States</option>
                  </select>
                  {errors.country && <p className={err}>{errors.country}</p>}
                </div>
                <div>
                  <label className={label} htmlFor="pay-postal">{form.country === 'CA' ? 'Postal code' : 'ZIP code'}</label>
                  <input id="pay-postal" value={form.postal} onChange={(e) => setField('postal', e.target.value)} className={input} placeholder={form.country === 'CA' ? 'A1A 1A1' : '12345'} />
                  {errors.postal && <p className={err}>{errors.postal}</p>}
                </div>
              </div>
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="font-semibold text-neutral-900 dark:text-white">Payment</legend>
              <div>
                <label className={label} htmlFor="pay-cardholderName">Cardholder name</label>
                <input id="pay-cardholderName" value={form.cardholderName} onChange={(e) => setField('cardholderName', e.target.value)} className={input} />
                {errors.cardholderName && <p className={err}>{errors.cardholderName}</p>}
              </div>
              <div>
                <label className={label} htmlFor="pay-cardNumber">Card number</label>
                <div className="relative">
                  <input
                    id="pay-cardNumber" inputMode="numeric" value={form.cardNumber}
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
                  <label className={label} htmlFor="pay-expiry">Expiry (MM/YYYY)</label>
                  <input id="pay-expiry" inputMode="numeric" value={form.expiry} onChange={(e) => onExpiryChange(e.target.value)} className={input} placeholder="12/2028" />
                  {errors.expiry && <p className={err}>{errors.expiry}</p>}
                </div>
                <div>
                  <label className={label} htmlFor="pay-cvv">CVV</label>
                  <input id="pay-cvv" inputMode="numeric" value={form.cvv} onChange={(e) => setField('cvv', e.target.value)} className={input} placeholder={cardType === 'amex' ? '1234' : '123'} />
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
              {submitting
                ? 'Processing…'
                : paymentType === 'recurring'
                  ? `Pre-authorize $${fee.toFixed(2)}/month (demo)`
                  : `Pay $${fee.toFixed(2)} (demo)`}
            </button>
          </form>
        </>
      )}

      <p className="mt-6">
        <Link to="/dashboard" className="text-sm font-medium text-purple-700 hover:underline dark:text-purple-400">
          ← Back to Dashboard
        </Link>
      </p>
    </div>
  );
}
