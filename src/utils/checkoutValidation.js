// Checkout validation — mirrors the MCDA 5510 final spec exactly.
// Full card number is validated here, in the browser, and NEVER sent to the
// backend. Only last_four + card_type + expiry + cardholder go to the API.

// --- Card type: 4 = Visa, 51-55 = MasterCard, 34/37 = Amex ---
export function detectCardType(number) {
  const value = String(number || '').trim();
  if (!/^[0-9 -]+$/.test(value)) return null;
  const digits = value.replace(/[ -]/g, '');
  if (/^4/.test(digits)) return 'visa';
  if (/^5[1-5]/.test(digits)) return 'mastercard';
  if (/^3[47]/.test(digits)) return 'amex';
  return null;
}

export function cardTypeLabel(type) {
  return { visa: 'Visa', mastercard: 'MasterCard', amex: 'American Express' }[type] || 'Card';
}

// Card number: prefix must match a known type AND length must match that type.
// Visa 4 / 16 digits, MasterCard 51-55 / 16 digits, Amex 34 or 37 / 15 digits.
export function validateCardNumber(number) {
  const value = String(number || '').trim();
  if (!value) return 'Card number is required.';
  if (!/^[0-9 -]+$/.test(value)) return 'Card number must contain only digits, spaces or hyphens.';
  const digits = value.replace(/[ -]/g, '');
  if (!digits) return 'Card number is required.';
  const type = detectCardType(number);
  if (!type) return 'Card number must start with 4 (Visa), 51-55 (MasterCard), or 34/37 (Amex).';
  const expected = type === 'amex' ? 15 : 16;
  if (digits.length !== expected) return `This ${cardTypeLabel(type)} number must be ${expected} digits.`;
  return null;
}

// Expiry: MM/YYYY, MM 01-12, YYYY 2016-2031, and not in the past.
export function validateExpiry(expiry) {
  const value = String(expiry || '').trim();
  if (!value) return 'Expiry date is required.';
  const m = value.match(/^(\d{2})\/(\d{4})$/);
  if (!m) return 'Expiry must be MM/YYYY.';
  const mm = parseInt(m[1], 10);
  const yyyy = parseInt(m[2], 10);
  if (mm < 1 || mm > 12) return 'Month must be 01-12.';
  if (yyyy < 2016 || yyyy > 2031) return 'Year must be 2016-2031.';
  const now = new Date();
  if (yyyy < now.getFullYear() || (yyyy === now.getFullYear() && mm < now.getMonth() + 1)) return 'This card is expired.';
  return null;
}

// CVV: digits only, 3 digits (4 for Amex). Validated, never sent or stored.
export function validateCvv(cvv, cardType) {
  const value = String(cvv || '').trim();
  if (!value) return 'CVV is required.';
  if (!/^\d+$/.test(value)) return 'CVV must be digits only.';
  const expected = cardType === 'amex' ? 4 : 3;
  if (value.length !== expected) return `CVV must be ${expected} digits for this card.`;
  return null;
}

// Names (full name, city, province/state, cardholder): letters, spaces,
// hyphens, apostrophes only. No digits, no other special characters.
const NAME_RE = /^[A-Za-z][A-Za-z'’\- ]*$/;
export function validateName(value, label) {
  const v = String(value || '').trim();
  if (!v) return `${label} is required.`;
  if (!NAME_RE.test(v)) return `${label} can only contain letters, spaces, hyphens, and apostrophes.`;
  return null;
}

export function validateEmail(email) {
  const v = String(email || '').trim();
  if (!v) return 'Email is required.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'Enter a valid email address.';
  return null;
}

// North American phone: 10 digits (a leading +1 / 1 is allowed and stripped).
export function validatePhone(phone) {
  const value = String(phone || '').trim();
  if (!value) return 'Phone number is required.';
  if (!/^\+?[0-9 ().-]+$/.test(value) || (value.startsWith('+') && !value.startsWith('+1'))) return 'Enter a valid North American phone number.';
  const digits = value.replace(/[^0-9]/g, '');
  const d = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (!digits) return 'Phone number is required.';
  if (d.length !== 10) return 'Enter a 10-digit North American phone number.';
  return null;
}

// Postal / ZIP depends on country. Canada: A1A 1A1. US: 12345 or 12345-6789.
export function validatePostal(postal, country) {
  const v = String(postal || '').trim();
  if (!v) return 'Postal / ZIP code is required.';
  if (country === 'CA') {
    if (!/^[A-Za-z]\d[A-Za-z][ ]?\d[A-Za-z]\d$/.test(v)) return 'Enter a valid Canadian postal code (A1A 1A1).';
  } else if (country === 'US') {
    if (!/^\d{5}(-\d{4})?$/.test(v)) return 'Enter a valid US ZIP code (12345 or 12345-6789).';
  } else {
    return 'Country must be Canada or the United States.';
  }
  return null;
}

export function validateRequired(value, label) {
  if (!String(value || '').trim()) return `${label} is required.`;
  return null;
}

// Validate the whole form at once. Returns an object of field -> error
// message (empty object = valid). `form` is the CheckoutPage form state.
export function validateCheckoutForm(form) {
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
  if (!['CA', 'US'].includes(form.country)) errors.country = 'Choose Canada or the United States.';
  const postalErr = ['CA', 'US'].includes(form.country) ? validatePostal(form.postal, form.country) : null;
  if (postalErr) errors.postal = postalErr;

  if (!/^[1-9][0-9]*$/.test(String(form.planId ?? '')) || !Number.isSafeInteger(Number(form.planId))) errors.planId = 'Choose a valid plan.';
  const holderErr = validateName(form.cardholderName, 'Cardholder name');
  if (holderErr) errors.cardholderName = holderErr;
  else if (form.cardholderName.trim().length > 100) errors.cardholderName = 'Cardholder name must be at most 100 characters.';
  const numErr = validateCardNumber(form.cardNumber);
  if (numErr) errors.cardNumber = numErr;
  const expErr = validateExpiry(form.expiry);
  if (expErr) errors.expiry = expErr;
  const cvvErr = validateCvv(form.cvv, cardType);
  if (cvvErr) errors.cvv = cvvErr;

  return errors;
}
