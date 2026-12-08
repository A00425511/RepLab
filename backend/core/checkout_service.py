"""Atomic demonstration checkout. No real payment processing."""
import hashlib
import json

from django.db import DatabaseError, IntegrityError, transaction
from rest_framework import serializers, status
from rest_framework.exceptions import APIException
from rest_framework.parsers import JSONParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Payment, PaymentMethod, PaymentPlan
from .serializers import PaymentMethodSerializer, StrictPaymentInputMixin


class CheckoutInputSerializer(StrictPaymentInputMixin, serializers.Serializer):
    payment_plan = serializers.IntegerField(min_value=1, max_value=9223372036854775807)
    request_id = serializers.UUIDField()
    payment_method = PaymentMethodSerializer()


class CheckoutConflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = 'This request ID was already used for different checkout details.'


class CheckoutUnavailable(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = 'Checkout could not be confirmed. Retry the same request ID.'


def fingerprint(plan_id, metadata):
    # Hash only validated metadata, not full card numbers or security codes.
    encoded = json.dumps({'payment_plan': plan_id, 'payment_method': metadata},
                         sort_keys=True, separators=(',', ':'), ensure_ascii=False)
    return hashlib.sha256(encoded.encode('utf-8')).hexdigest()


def receipt(payment, digest):
    if payment.checkout_fingerprint != digest:
        raise CheckoutConflict()
    if not payment.checkout_receipt:
        raise CheckoutUnavailable()
    return {'payment_id': payment.pk, **payment.checkout_receipt}


def complete_checkout(user, data):
    key = data['request_id']
    plan_id = data['payment_plan']
    metadata = dict(data['payment_method'])
    digest = fingerprint(plan_id, metadata)
    try:
        with transaction.atomic():
            existing = Payment.objects.filter(user=user, checkout_request_id=key).first()
            if existing is not None:
                return receipt(existing, digest), status.HTTP_200_OK

            # Lock the authoritative plan where supported (e.g. PostgreSQL).
            plan = PaymentPlan.objects.select_for_update().filter(pk=plan_id).first()
            if plan is None or plan.price <= 0 or plan.duration_days <= 0:
                raise serializers.ValidationError({'payment_plan': 'Choose a valid paid subscription plan.'})
            method = PaymentMethod.objects.create(user=user, **metadata)
            confirmation = {
                'plan_name': plan.name,
                'amount': format(plan.price, '.2f'),
                'status': 'completed',
                'card_type': method.card_type,
                'last_four': method.last_four,
                'demo': True,
            }
            payment = Payment.objects.create(
                user=user, payment_method=method, payment_plan=plan,
                amount=plan.price, status='completed', checkout_request_id=key,
                checkout_fingerprint=digest, checkout_receipt=confirmation,
            )
            return receipt(payment, digest), status.HTTP_201_CREATED
    except IntegrityError:
        # The atomic block has rolled back, including the newly created method.
        # A concurrent request may have won the unique-key race.
        try:
            existing = Payment.objects.filter(user=user, checkout_request_id=key).first()
        except DatabaseError:
            raise CheckoutUnavailable() from None
        if existing is not None:
            return receipt(existing, digest), status.HTTP_200_OK
        raise CheckoutUnavailable() from None
    except DatabaseError:
        # SQLite lock contention or other database failures: safe same-ID retry.
        raise CheckoutUnavailable() from None


class CheckoutView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]

    def post(self, request):
        serializer = CheckoutInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result, code = complete_checkout(request.user, serializer.validated_data)
        return Response(result, status=code)
