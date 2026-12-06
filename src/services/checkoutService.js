import { apiRequest } from './api.js';
import { getCsrfToken } from './authService.js';
import { detectCardType, validateCheckoutForm } from '../utils/checkoutValidation.js';

// Only demonstration metadata leaves the browser. Never include PAN or CVV.
export function buildCheckoutPayload(form, requestId) {
  if (Object.keys(validateCheckoutForm(form)).length) {
    throw new Error('Check the checkout form before submitting.');
  }
  const [month, year] = form.expiry.trim().split('/');
  return {
    payment_plan: Number(form.planId),
    request_id: requestId,
    payment_method: {
      card_type: detectCardType(form.cardNumber),
      last_four: form.cardNumber.replace(/[^0-9]/g, '').slice(-4),
      expiry_month: Number(month),
      expiry_year: Number(year),
      cardholder_name: form.cardholderName.trim(),
    },
  };
}

export async function submitCheckout(form, requestId) {
  const body = buildCheckoutPayload(form, requestId);
  if (typeof requestId !== 'string' || !requestId) {
    throw new Error('Checkout request ID is required.');
  }
  const csrfToken = await getCsrfToken();
  return apiRequest('/api/checkout/', { method: 'POST', csrfToken, body });
}
