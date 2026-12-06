"""S3-T05: red-baseline and regression tests for demonstration checkout.

Run with DJANGO_DB=sqlite and Django's in-memory test database only.
The /api/checkout/ contract is intentionally tested before implementation.
No real payment processing or real payment credentials are used.
"""
from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.db import connection, IntegrityError
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from .models import Payment, PaymentMethod, PaymentPlan

User = get_user_model()


@override_settings(PASSWORD_HASHERS=['django.contrib.auth.hashers.MD5PasswordHasher'])
class CheckoutTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        name = str(connection.settings_dict['NAME'])
        if connection.vendor != 'sqlite' or not (
            name == ':memory:' or (name.startswith('file:') and 'mode=memory' in name)
        ):
            raise RuntimeError('Checkout QA requires an isolated in-memory SQLite test database.')
        cls.today = timezone.localdate()
        if cls.today.year > 2031:
            raise RuntimeError('Course expiry-year rule must be reviewed after 2031.')
        def make_user(name, role):
            user = User.objects.create_user(username=name, email=f'{name}@example.invalid')
            user.profile.role = role
            user.profile.save()
            return user
        cls.buyer = make_user('checkout_qa_buyer', 'athlete')
        cls.other = make_user('checkout_qa_other', 'athlete')
        cls.coach = make_user('checkout_qa_coach', 'coach')
        cls.admin = make_user('checkout_qa_admin', 'admin')
        cls.plan = PaymentPlan.objects.create(name='QA Monthly', price=Decimal('29.99'), duration_days=30)
        cls.plan_b = PaymentPlan.objects.create(name='QA Quarterly', price=Decimal('79.99'), duration_days=90)
        metadata = dict(card_type='visa', last_four='4242', expiry_month=12,
                        expiry_year=min(cls.today.year + 2, 2031), cardholder_name='Demo User')
        cls.method_a = PaymentMethod.objects.create(user=cls.buyer, **metadata)
        cls.method_b = PaymentMethod.objects.create(user=cls.other, **metadata)
        cls.payment_a = Payment.objects.create(user=cls.buyer, payment_method=cls.method_a,
            payment_plan=cls.plan, amount=cls.plan.price, status='completed')
        cls.payment_b = Payment.objects.create(user=cls.other, payment_method=cls.method_b,
            payment_plan=cls.plan, amount=cls.plan.price, status='completed')

    def setUp(self):
        self.client = APIClient(raise_request_exception=False)
        self.client.force_authenticate(user=self.buyer)

    def status(self, response, *expected):
        # Do not include request/response bodies in test failure logs.
        self.assertIn(response.status_code, expected,
                      f'Expected HTTP {expected}; received {response.status_code}')

    def snapshot(self):
        return {m.__name__: list(m.objects.order_by('pk').values())
                for m in (PaymentPlan, PaymentMethod, Payment)}

    def reject(self, method, url, payload=None, allowed=(400, 403, 404, 405)):
        before = self.snapshot()
        call = getattr(self.client, method)
        response = call(url, payload, format='json') if payload is not None else call(url)
        self.assertEqual(self.snapshot(), before, 'Rejected request changed payment data')
        self.status(response, *allowed)
        return response

    def metadata(self, **changes):
        data = dict(card_type='visa', last_four='4242', expiry_month=12,
                    expiry_year=min(self.today.year + 2, 2031), cardholder_name='Demo User')
        data.update(changes)
        return data

    def payload(self, **changes):
        data = dict(payment_plan=self.plan.pk, request_id=str(uuid4()), payment_method=self.metadata())
        data.update(changes)
        return data

    def checkout(self, payload):
        return self.client.post('/api/checkout/', payload, format='json')

    def rows(self, response):
        self.status(response, 200)
        data = response.json()
        return data if isinstance(data, list) else data['results']

    def assert_created(self, response, user, plan, metadata=None):
        self.status(response, 201)
        data = response.json()
        self.assertEqual(data['plan_name'], plan.name)
        self.assertEqual(Decimal(str(data['amount'])), plan.price)
        self.assertEqual(data['status'], 'completed')
        self.assertIs(data['demo'], True)
        payment = Payment.objects.get(pk=data['payment_id'])
        self.assertEqual(payment.user_id, user.pk)
        self.assertEqual(payment.payment_plan_id, plan.pk)
        self.assertEqual(payment.amount, plan.price)
        self.assertEqual(payment.status, 'completed')
        self.assertEqual(payment.payment_method.user_id, user.pk)
        self.assertEqual(data['last_four'], payment.payment_method.last_four)
        self.assertEqual(data['card_type'], payment.payment_method.card_type)
        if metadata:
            for key, value in metadata.items():
                self.assertEqual(getattr(payment.payment_method, key), value)
        return payment

    # Existing endpoint positive controls and authorization.
    def test_01_authenticated_can_list_plans(self):
        rows = self.rows(self.client.get('/api/payment-plans/'))
        self.assertEqual({r['id'] for r in rows}, {self.plan.pk, self.plan_b.pk})

    def test_02_guest_denied_existing_payment_apis(self):
        self.client.force_authenticate(user=None)
        for path in ('payment-plans', 'payment-methods', 'payments'):
            with self.subTest(path=path):
                self.status(self.client.get(f'/api/{path}/'), 401, 403)
                self.reject('post', f'/api/{path}/', {}, allowed=(401, 403))

    def test_03_payment_and_method_lists_are_owned(self):
        for path, pk in [('payments', self.payment_a.pk), ('payment-methods', self.method_a.pk)]:
            with self.subTest(path=path):
                self.assertEqual([r['id'] for r in self.rows(self.client.get(f'/api/{path}/'))], [pk])

    def test_04_foreign_payment_and_method_reads_denied(self):
        for path, pk in [('payments', self.payment_b.pk), ('payment-methods', self.method_b.pk)]:
            with self.subTest(path=path):
                self.status(self.client.get(f'/api/{path}/{pk}/'), 403, 404)

    def test_05_foreign_payment_and_method_writes_denied(self):
        for path, pk, data in [('payments', self.payment_b.pk, {'status': 'failed'}),
                               ('payment-methods', self.method_b.pk, {'last_four': '1234'})]:
            with self.subTest(path=path):
                self.reject('patch', f'/api/{path}/{pk}/', data, allowed=(403, 404, 405))
                self.reject('delete', f'/api/{path}/{pk}/', allowed=(403, 404, 405))

    def test_06_non_admin_cannot_manage_plans(self):
        for user in (self.buyer, self.coach):
            self.client.force_authenticate(user=user)
            self.reject('post', '/api/payment-plans/', {'name':'QA New','price':'10.00','duration_days':7}, allowed=(403,))
            self.reject('patch', f'/api/payment-plans/{self.plan.pk}/', {'price':'0.01'}, allowed=(403,))
            self.reject('delete', f'/api/payment-plans/{self.plan.pk}/', allowed=(403,))

    def test_07_admin_can_create_valid_plan(self):
        self.client.force_authenticate(user=self.admin)
        r = self.client.post('/api/payment-plans/', {'name':'QA New','price':'19.99','duration_days':7}, format='json')
        self.status(r, 201)
        self.assertEqual(PaymentPlan.objects.get(pk=r.json()['id']).price, Decimal('19.99'))

    def test_08_valid_method_creation_binds_authenticated_user(self):
        r = self.client.post('/api/payment-methods/', self.metadata(), format='json')
        self.status(r, 201)
        method = PaymentMethod.objects.get(pk=r.json()['id'])
        self.assertEqual(method.user_id, self.buyer.pk)
        self.assertEqual(method.last_four, '4242')

    # Server-side metadata and plan validation.
    def test_09_method_last_four_must_be_four_ascii_digits(self):
        for value in ('12', 'ABCD', '12x4', '１２３４', '12345'):
            with self.subTest(value=value):
                self.reject('post', '/api/payment-methods/', self.metadata(last_four=value), allowed=(400,))

    def test_10_method_expiry_month_range(self):
        for month in (0, -1, 13):
            with self.subTest(month=month):
                self.reject('post', '/api/payment-methods/', self.metadata(expiry_month=month), allowed=(400,))

    def test_11_method_expiry_year_range(self):
        for year in (2015, 2032):
            with self.subTest(year=year):
                self.reject('post', '/api/payment-methods/', self.metadata(expiry_year=year), allowed=(400,))

    def test_12_expired_method_rejected(self):
        last_month = self.today.replace(day=1) - timedelta(days=1)
        self.reject('post', '/api/payment-methods/', self.metadata(expiry_month=last_month.month,
                    expiry_year=last_month.year), allowed=(400,))

    def test_13_invalid_cardholder_names(self):
        for name in ('', '  ', 'Demo123', '<script>', 'A'*101):
            with self.subTest(name=name):
                self.reject('post', '/api/payment-methods/', self.metadata(cardholder_name=name), allowed=(400,))

    def test_14_unsupported_card_type(self):
        self.reject('post', '/api/payment-methods/', self.metadata(card_type='unknown'), allowed=(400,))

    def test_15_direct_method_rejects_sensitive_unknown_fields(self):
        for field in ('card_number', 'cardNumber', 'cvv', 'cvc'):
            with self.subTest(field=field):
                self.reject('post', '/api/payment-methods/', self.metadata(**{field:'DO-NOT-ACCEPT'}), allowed=(400,))

    def test_16_nonpositive_plan_price_rejected(self):
        self.client.force_authenticate(user=self.admin)
        for price in ('-1.00', '0.00'):
            with self.subTest(price=price):
                self.reject('post', '/api/payment-plans/', {'name':'QA Invalid','price':price,'duration_days':30}, allowed=(400,))

    def test_17_nonpositive_plan_duration_rejected(self):
        self.client.force_authenticate(user=self.admin)
        for days in (0, -1):
            with self.subTest(days=days):
                self.reject('post', '/api/payment-plans/', {'name':'QA Invalid','price':'10.00','duration_days':days}, allowed=(400,))

    # The generic payment endpoint becomes read-only; checkout is the sole write path.
    def test_18_legacy_payment_creation_disabled(self):
        base = dict(payment_method=self.method_a.pk, payment_plan=self.plan.pk, amount='29.99', status='completed')
        for changes in ({}, {'amount':'0.01'}, {'status':'failed'}, {'payment_method':self.method_b.pk},
                        {'payment_method':None}, {'payment_plan':None}):
            with self.subTest(changes=changes):
                self.reject('post', '/api/payments/', {**base, **changes}, allowed=(405,))

    def test_19_own_payment_cannot_be_rewritten(self):
        for data in ({'amount':'0.01'}, {'status':'failed'}, {'payment_plan':self.plan_b.pk}, {'payment_method':self.method_b.pk}):
            with self.subTest(data=data):
                self.reject('patch', f'/api/payments/{self.payment_a.pk}/', data, allowed=(405,))

    def test_20_own_payment_cannot_be_deleted(self):
        self.reject('delete', f'/api/payments/{self.payment_a.pk}/', allowed=(405,))

    # New atomic checkout API: initially red because the route does not exist.
    def test_21_guest_checkout_denied(self):
        self.client.force_authenticate(user=None)
        self.reject('post', '/api/checkout/', self.payload(), allowed=(401, 403))

    def test_22_valid_checkout_returns_authoritative_result(self):
        before = (Payment.objects.count(), PaymentMethod.objects.count())
        data = self.payload()
        self.assert_created(self.checkout(data), self.buyer, self.plan, data['payment_method'])
        self.assertEqual((Payment.objects.count(), PaymentMethod.objects.count()), (before[0]+1, before[1]+1))

    def test_23_invalid_or_missing_checkout_plan(self):
        for value in (None, 'invalid', 999999):
            with self.subTest(value=value):
                self.reject('post', '/api/checkout/', self.payload(payment_plan=value), allowed=(400, 404))
        # A legacy invalid plan can exist despite future serializer validation.
        invalid = PaymentPlan.objects.create(name='QA Legacy Invalid', price=Decimal('-1.00'), duration_days=0)
        self.reject('post', '/api/checkout/', self.payload(payment_plan=invalid.pk), allowed=(400,))

    def test_24_invalid_checkout_metadata_rejected_atomically(self):
        for metadata in (self.metadata(last_four='ABCD'), self.metadata(expiry_month=13),
                         self.metadata(cardholder_name='Demo123'), None, self.method_b.pk):
            with self.subTest(metadata=metadata):
                self.reject('post', '/api/checkout/', self.payload(payment_method=metadata), allowed=(400,))

    def test_25_checkout_rejects_client_controlled_price_status_identity(self):
        for data in ({'amount':'0.01'}, {'status':'completed'}, {'user':self.other.pk}):
            with self.subTest(data=data):
                self.reject('post', '/api/checkout/', self.payload(**data), allowed=(400,))

    def test_26_checkout_rejects_sensitive_fields_at_both_levels(self):
        for field in ('card_number', 'cardNumber', 'cvv', 'cvc'):
            with self.subTest(field=field):
                self.reject('post', '/api/checkout/', self.payload(**{field:'DO-NOT-ACCEPT'}), allowed=(400,))
                self.reject('post', '/api/checkout/', self.payload(payment_method=self.metadata(**{field:'DO-NOT-ACCEPT'})), allowed=(400,))

    def test_27_same_request_replayed_without_duplicate(self):
        data = self.payload()
        first = self.assert_created(self.checkout(data), self.buyer, self.plan)
        before = self.snapshot()
        replay = self.checkout(data)
        self.status(replay, 200)
        self.assertEqual(replay.json()['payment_id'], first.pk)
        self.assertEqual(self.snapshot(), before)

    def test_28_reused_request_id_with_different_payload_conflicts(self):
        data = self.payload()
        self.assert_created(self.checkout(data), self.buyer, self.plan)
        self.reject('post', '/api/checkout/', {**data, 'payment_plan':self.plan_b.pk}, allowed=(409,))
        self.reject('post', '/api/checkout/', {**data, 'payment_method':self.metadata(last_four='1111')}, allowed=(409,))

    def test_29_new_request_ids_allow_distinct_purchases(self):
        first = self.assert_created(self.checkout(self.payload()), self.buyer, self.plan)
        second = self.assert_created(self.checkout(self.payload()), self.buyer, self.plan)
        self.assertNotEqual(first.pk, second.pk)

    def test_30_payment_failure_rolls_back_method_creation(self):
        before = self.snapshot()
        # Simulate a database write failure, not a real payment failure.
        with patch.object(Payment, 'save', side_effect=IntegrityError('Simulated QA failure')) as save:
            response = self.checkout(self.payload())
        self.assertTrue(save.called, 'Checkout did not attempt to save a payment')
        self.assertEqual(self.snapshot(), before, 'Partial checkout records survived rollback')
        self.status(response, 500, 503)

    def test_31_request_ids_scoped_to_authenticated_user(self):
        data = self.payload()
        first = self.assert_created(self.checkout(data), self.buyer, self.plan)
        self.client.force_authenticate(user=self.other)
        second = self.assert_created(self.checkout(data), self.other, self.plan)
        self.assertNotEqual(first.pk, second.pk)

    def test_32_missing_or_malformed_request_id(self):
        data = self.payload()
        del data['request_id']
        self.reject('post', '/api/checkout/', data, allowed=(400,))
        for value in ('not-a-uuid', '', None):
            with self.subTest(value=value):
                self.reject('post', '/api/checkout/', self.payload(request_id=value), allowed=(400,))

    def test_33_all_authenticated_application_roles_can_checkout(self):
        for user in (self.buyer, self.coach, self.admin):
            with self.subTest(role=user.profile.role):
                self.client.force_authenticate(user=user)
                self.assert_created(self.checkout(self.payload()), user, self.plan)

    def test_34_method_partial_update_validates_effective_metadata(self):
        self.reject('patch', f'/api/payment-methods/{self.method_a.pk}/', {'expiry_month':13}, allowed=(400,))
        self.reject('patch', f'/api/payment-methods/{self.method_a.pk}/', {'last_four':'ABCD'}, allowed=(400,))

    def test_35_session_checkout_requires_csrf(self):
        client = APIClient(enforce_csrf_checks=True, raise_request_exception=False)
        client.force_login(self.buyer)
        before = self.snapshot()
        response = client.post('/api/checkout/', self.payload(), format='json')
        self.status(response, 403)
        self.assertEqual(self.snapshot(), before)
