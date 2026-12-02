from django.urls import include, path
from rest_framework.routers import DefaultRouter
from .views import (
    ExerciseViewSet, PaymentPlanViewSet, PersonalRecordViewSet,
    ProfileViewSet, ProgramViewSet, WorkoutExerciseViewSet, WorkoutViewSet,
    OrganizationViewSet, MembershipViewSet, AthleteGroupViewSet, ProgramDayViewSet, ProgramAssignmentViewSet, WorkoutLogViewSet,
    LogSetViewSet, PaymentMethodViewSet, PaymentViewSet
)

router = DefaultRouter()
router.register(r'profiles', ProfileViewSet)
router.register(r'exercises', ExerciseViewSet)
router.register(r'personal-records', PersonalRecordViewSet, basename='personal-records')
router.register(r'workouts', WorkoutViewSet)
router.register(r'workout-exercises', WorkoutExerciseViewSet)
router.register(r'programs', ProgramViewSet)
router.register(r'organizations', OrganizationViewSet)
router.register(r'memberships', MembershipViewSet)
router.register(r'athlete-groups', AthleteGroupViewSet)
router.register(r'payment-plans', PaymentPlanViewSet)
router.register(r'program-days', ProgramDayViewSet)
router.register(r'program-assignments', ProgramAssignmentViewSet)
router.register(r'workout-logs', WorkoutLogViewSet)
router.register(r'log-sets', LogSetViewSet)
router.register(r'payment-methods', PaymentMethodViewSet)
router.register(r'payments', PaymentViewSet)

urlpatterns = [
    path('', include(router.urls)),
]