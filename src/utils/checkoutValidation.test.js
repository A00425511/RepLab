// S3-T05: Node built-in test runner, no third-party framework required.
// All card numbers are fictional demonstration/test values.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  detectCardType, validateCardNumber, validateExpiry, validateCvv,
  validateName, validateEmail, validatePhone, validatePostal,
  validateRequired, validateCheckoutForm,
} from './checkoutValidation.js';

const year = Math.min(new Date().getFullYear() + 2, 2031);
const expiry = `12/${year}`;
const validForm = (changes = {}) => ({
  fullName: 'Demo User', email: 'demo@example.invalid', phone: '902-555-0100',
  address: '10 Demo Street', city: 'Halifax', province: 'Nova Scotia',
  country: 'CA', postal: 'B3H 1A1', planId: '8', cardholderName: 'Demo User',
  cardNumber: '4242 4242 4242 4242', expiry, cvv: '123', ...changes,
});
const valid = (result) => assert.equal(result, null);
const invalid = (result) => assert.equal(typeof result, 'string', 'Expected validation error');

test('FE-01 detects supported card types', () => {
  assert.equal(detectCardType('4242 4242 4242 4242'), 'visa');
  assert.equal(detectCardType('5555 5555 5555 4444'), 'mastercard');
  assert.equal(detectCardType('378282246310005'), 'amex');
  assert.equal(detectCardType('6011000990139424'), null);
});
test('FE-02 accepts valid Visa format', () => valid(validateCardNumber('4242 4242 4242 4242')));
test('FE-03 accepts valid Mastercard format', () => valid(validateCardNumber('5555-5555-5555-4444')));
test('FE-04 accepts valid Amex format', () => valid(validateCardNumber('378282246310005')));
test('FE-05 rejects unsupported card prefixes', () => invalid(validateCardNumber('6011000990139424')));
test('FE-06 rejects missing or incorrect card lengths', () => {
  for (const x of ['', '4242', '42424242424242424', '3782822463100050']) invalid(validateCardNumber(x));
});
test('FE-07 rejects letters and unsupported punctuation in card number', () => {
  for (const x of ['4242x424242424242', '4242@4242@4242@4242']) invalid(validateCardNumber(x));
  assert.equal(detectCardType('x4242424242424242'), null);
});
test('FE-08 accepts allowed future expiry', () => valid(validateExpiry(expiry)));
test('FE-09 rejects invalid expiry format and months', () => {
  for (const x of ['', `1/${year}`, `00/${year}`, `13/${year}`, `12-${year}`]) invalid(validateExpiry(x));
});
test('FE-10 rejects expiry years outside course limits', () => {
  invalid(validateExpiry('12/2015')); invalid(validateExpiry('12/2032'));
});
test('FE-11 rejects expired month and accepts current month', () => {
  const now = new Date();
  const previous = new Date(now.getFullYear(), now.getMonth()-1, 1);
  const fmt = (d) => `${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
  invalid(validateExpiry(fmt(previous))); valid(validateExpiry(fmt(now)));
});
test('FE-12 accepts card-specific CVV lengths', () => {
  valid(validateCvv('123','visa')); valid(validateCvv('123','mastercard')); valid(validateCvv('1234','amex'));
});
test('FE-13 rejects incorrect CVV lengths and non-digits', () => {
  for (const x of ['', '12', '1234', '12x']) invalid(validateCvv(x,'visa'));
  invalid(validateCvv('123','amex'));
});
test('FE-14 accepts allowed name characters', () => valid(validateName("Anne-Marie O'Neil",'Name')));
test('FE-15 rejects blank names, digits and unsupported punctuation', () => {
  for (const x of ['', '  ', 'Demo123', 'Demo@User']) invalid(validateName(x,'Name'));
});
test('FE-16 validates email syntax', () => {
  valid(validateEmail('demo@example.invalid'));
  for (const x of ['', 'demo', 'demo@example', 'demo @example.invalid']) invalid(validateEmail(x));
});
test('FE-17 accepts North American phone formats', () => {
  for (const x of ['9025550100','(902) 555-0100','+1 902-555-0100']) valid(validatePhone(x));
});
test('FE-18 rejects phone lengths and unsupported characters', () => {
  for (const x of ['', '902555010', '29025550100', '902x5550100', '902@555@0100']) invalid(validatePhone(x));
});
test('FE-19 validates Canadian postal format', () => {
  valid(validatePostal('B3H 1A1','CA')); valid(validatePostal('b3h1a1','CA'));
  invalid(validatePostal('12345','CA'));
});
test('FE-20 validates US ZIP format and country', () => {
  valid(validatePostal('12345','US')); valid(validatePostal('12345-6789','US'));
  invalid(validatePostal('B3H 1A1','US')); invalid(validatePostal('12345','XX'));
});
test('FE-21 required address is not blank', () => {
  valid(validateRequired('10 Demo Street','Address')); invalid(validateRequired('  ','Address'));
});
test('FE-22 complete valid Canadian and US forms pass', () => {
  assert.deepEqual(validateCheckoutForm(validForm()), {});
  assert.deepEqual(validateCheckoutForm(validForm({country:'US',province:'New York',postal:'12345'})), {});
});
test('FE-23 missing fields map to individual errors', () => {
  const fields = ['fullName','email','phone','address','city','province','country','planId','cardholderName','cardNumber','expiry','cvv'];
  for (const field of fields) assert.equal(typeof validateCheckoutForm(validForm({[field]:''}))[field], 'string', field);
  assert.equal(typeof validateCheckoutForm(validForm({postal:''})).postal,'string');
});
test('FE-24 unsupported country identified as country error', () => {
  assert.equal(typeof validateCheckoutForm(validForm({country:'XX'})).country, 'string');
});
test('FE-25 invalid plan IDs rejected', () => {
  for (const planId of ['0','-1','abc','1.5']) assert.equal(typeof validateCheckoutForm(validForm({planId})).planId,'string');
});
test('FE-26 Amex form enforces four-digit CVV', () => {
  const form = validForm({cardNumber:'378282246310005',cvv:'1234'});
  assert.deepEqual(validateCheckoutForm(form), {});
  assert.equal(typeof validateCheckoutForm({...form,cvv:'123'}).cvv,'string');
});

// Integration contract for the future checkoutService.js. Import inside each
// test so the missing module produces a red test, not a suite-load failure.
// submitCheckout(form, requestId) must fetch CSRF, send one safe JSON object,
// and return the authoritative server response without additional payment POSTs.
function mockResponse(data, status=200) {
  return new Response(JSON.stringify(data), {status,headers:{'Content-Type':'application/json'}});
}
test('FE-27 checkout sends one CSRF-protected safe JSON request', async (t) => {
  const { submitCheckout } = await import('../services/checkoutService.js');
  const calls = [];
  const result = {payment_id:11,plan_name:'QA Monthly',amount:'29.99',status:'completed',card_type:'visa',last_four:'4242',demo:true};
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    calls.push({path,options});
    return path === '/api/auth/csrf/' ? mockResponse({csrfToken:'qa-token'}) : mockResponse(result,201);
  });
  const requestId = randomUUID();
  assert.deepEqual(await submitCheckout(validForm(),requestId),result);
  assert.deepEqual(calls.map((c)=>c.path),['/api/auth/csrf/','/api/checkout/']);
  const options = calls[1].options;
  assert.equal(options.method,'POST');
  assert.equal(options.headers['X-CSRFToken'],'qa-token');
  assert.equal(options.credentials,'same-origin');
  assert.deepEqual(JSON.parse(options.body),{
    payment_plan:8, request_id:requestId,
    payment_method:{card_type:'visa',last_four:'4242',expiry_month:12,expiry_year:year,cardholder_name:'Demo User'},
  });
});
test('FE-28 missing CSRF token prevents payment request', async (t) => {
  const { submitCheckout } = await import('../services/checkoutService.js');
  const calls=[];
  t.mock.method(globalThis,'fetch',async(path)=>{calls.push(path);return mockResponse({});});
  await assert.rejects(submitCheckout(validForm(),randomUUID()));
  assert.deepEqual(calls,['/api/auth/csrf/']);
});
test('FE-29 backend rejection is propagated without fake success', async (t) => {
  const { submitCheckout } = await import('../services/checkoutService.js');
  t.mock.method(globalThis,'fetch',async(path)=>path==='/api/auth/csrf/'
    ?mockResponse({csrfToken:'qa-token'}):mockResponse({detail:'Plan unavailable.'},400));
  await assert.rejects(submitCheckout(validForm(),randomUUID()),(err)=>err.status===400);
});
test('FE-30 retry uses same request ID and does not invent another', async (t) => {
  const { submitCheckout } = await import('../services/checkoutService.js');
  const ids=[];
  t.mock.method(globalThis,'fetch',async(path,options)=>{
    if(path==='/api/auth/csrf/') return mockResponse({csrfToken:'qa-token'});
    ids.push(JSON.parse(options.body).request_id);
    if(ids.length===1) throw new Error('Simulated connection failure');
    return mockResponse({payment_id:11,status:'completed',demo:true});
  });
  const id=randomUUID();
  await assert.rejects(submitCheckout(validForm(),id));
  await submitCheckout(validForm(),id);
  assert.deepEqual(ids,[id,id]);
});
