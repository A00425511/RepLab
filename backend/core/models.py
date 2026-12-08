from django.db import models
from django.conf import settings

class Profile(models.Model):
    ROLE_CHOICES = [
        ('athlete', 'Athlete'),
        ('coach', 'Coach'),
        ('admin', 'Admin'),
    ]
    role = models.CharField(max_length=10, choices=ROLE_CHOICES, default='athlete')
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    bio = models.TextField(blank=True)

class Exercise(models.Model):
    LATERALITY_CHOICES = [
        ('unilateral', 'Unilateral'),
        ('bilateral', 'Bilateral'),
    ]
    CONTRACTION_CHOICES = [
        ('isometric', 'Isometric'),
        ('concentric', 'Concentric'),
        ('eccentric', 'Eccentric'),
    ]
    name = models.CharField(max_length=100)
    muscle_group = models.CharField(max_length=50)
    description = models.TextField(blank=True)
    laterality = models.CharField(max_length=20, choices=LATERALITY_CHOICES, default='bilateral')
    contraction_type = models.CharField(max_length=20, choices=CONTRACTION_CHOICES, default='concentric')
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    
class PersonalRecord(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    exercise = models.ForeignKey(Exercise, on_delete=models.CASCADE)
    weight = models.FloatField()
    reps = models.IntegerField()
    date = models.DateField(auto_now_add=True)

class Workout(models.Model):
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)

class WorkoutExercise(models.Model):
    workout = models.ForeignKey(Workout, on_delete=models.CASCADE)
    exercise = models.ForeignKey(Exercise, on_delete=models.CASCADE)
    sets = models.IntegerField()
    reps = models.IntegerField()
    order = models.IntegerField(default=0)
    target_weight = models.FloatField(null=True, blank=True)
    rest_seconds = models.IntegerField(null=True, blank=True)
    notes = models.TextField(blank=True)

class Program(models.Model):
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)

class PaymentPlan(models.Model):
    BILLING_PERIOD_CHOICES = [
        ('monthly', 'Monthly'),
        ('yearly', 'Yearly'),
    ]
    name = models.CharField(max_length=50)
    price = models.DecimalField(max_digits=6, decimal_places=2)
    duration_days = models.IntegerField()
    billing_period = models.CharField(max_length=20, choices=BILLING_PERIOD_CHOICES, default='monthly')
    name = models.CharField(max_length=50)
    price = models.DecimalField(max_digits=6, decimal_places=2)
    duration_days = models.IntegerField()
    visible_to_organizations = models.ManyToManyField(
        'Organization', blank=True, related_name='visible_plans'
    )

class Organization(models.Model):
    name = models.CharField(max_length=100)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='owned_organizations')
    subscription_plan = models.ForeignKey(PaymentPlan, on_delete=models.SET_NULL, null=True, blank=True, related_name='organizations')
    is_hidden_in_search = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    athlete_fee = models.DecimalField(max_digits=8, decimal_places=2, default=0)

    def __str__(self):
        return self.name


class Membership(models.Model):
    ROLE_IN_ORG_CHOICES = [
        ('coach', 'Coach'),
        ('athlete', 'Athlete'),
        ('pt', 'PT'),
    ]
    STATUS_CHOICES = [
        ('invited', 'Invited'),
        ('active', 'Active'),
    ]
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='memberships')
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='memberships')
    role_in_org = models.CharField(max_length=20, choices=ROLE_IN_ORG_CHOICES)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='invited')
    joined_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        unique_together = ['user', 'organization']

    def __str__(self):
        return f"{self.user} — {self.organization} ({self.role_in_org})"


class AthleteGroup(models.Model):
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='athlete_groups')
    name = models.CharField(max_length=100)
    sport = models.CharField(max_length=50, blank=True)
    gender_category = models.CharField(max_length=50, blank=True)
    coach = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='coached_groups')
    members = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name='athlete_groups')

    def __str__(self):
        return f"{self.name} ({self.organization})"

class ProgramDay(models.Model):
    program = models.ForeignKey(Program, on_delete=models.CASCADE, related_name='days')
    workout = models.ForeignKey(Workout, on_delete=models.CASCADE, related_name='program_days')
    day_number = models.IntegerField()
    order = models.IntegerField(default=0)

class ProgramAssignment(models.Model):
    program = models.ForeignKey(Program, on_delete=models.CASCADE, related_name='assignments')
    athlete = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='program_assignments')
    assigned_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='assigned_programs')
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)

class WorkoutLog(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='workout_logs')
    workout = models.ForeignKey(Workout, on_delete=models.CASCADE, related_name='logs')
    date = models.DateField(auto_now_add=True)
    completed = models.BooleanField(default=False)
    notes = models.TextField(blank=True)
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

class LogSet(models.Model):
    workout_log = models.ForeignKey(WorkoutLog, on_delete=models.CASCADE, related_name='sets')
    workout_exercise = models.ForeignKey(WorkoutExercise, on_delete=models.CASCADE, related_name='log_sets')
    set_number = models.IntegerField()
    reps = models.IntegerField()
    weight = models.FloatField(null=True, blank=True)
    completed = models.BooleanField(default=False)

class PaymentMethod(models.Model):
    CARD_TYPE_CHOICES = [
        ('visa', 'Visa'),
        ('mastercard', 'MasterCard'),
        ('amex', 'American Express'),
    ]
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='payment_methods')
    card_type = models.CharField(max_length=20, choices=CARD_TYPE_CHOICES)
    last_four = models.CharField(max_length=4)
    expiry_month = models.IntegerField()
    expiry_year = models.IntegerField()
    cardholder_name = models.CharField(max_length=100)

class Payment(models.Model):
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('completed', 'Completed'),
        ('failed', 'Failed'),
    ]
    PAYMENT_TYPE_CHOICES = [
        ('one_time', 'One-time'),
        ('recurring', 'Recurring (monthly)'),
    ]
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='payments')
    payment_method = models.ForeignKey(PaymentMethod, on_delete=models.SET_NULL, null=True, related_name='payments')
    payment_plan = models.ForeignKey(PaymentPlan, on_delete=models.SET_NULL, null=True, blank=True, related_name='payments')
    amount = models.DecimalField(max_digits=8, decimal_places=2)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')
    payment_date = models.DateTimeField(auto_now_add=True)
    # Athlete -> admin payments: who receives it, and for which org.
    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='received_payments')
    organization = models.ForeignKey(Organization, on_delete=models.SET_NULL, null=True, blank=True, related_name='payments')
    # 'recurring' records a pre-authorized monthly payment (demo only — no
    # actual monthly charging happens anywhere in the app).
    payment_type = models.CharField(max_length=20, choices=PAYMENT_TYPE_CHOICES, default='one_time')

    # Legacy payments have no checkout request ID. The unique constraint
    # permits multiple NULL keys, while protecting every new checkout.
    checkout_request_id = models.UUIDField(blank=True, null=True, editable=False)
    checkout_fingerprint = models.CharField(max_length=64, blank=True, default='', editable=False)
    checkout_receipt = models.JSONField(default=dict, blank=True, editable=False)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('user', 'checkout_request_id'),
                                    name='unique_user_checkout_request'),
        ]

