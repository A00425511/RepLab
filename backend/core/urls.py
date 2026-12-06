from django.urls import include, path
from rest_framework.routers import DefaultRouter
from . import coach_athlete_views as cav
from .checkout_service import CheckoutView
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

# Aggregate endpoints. Declared before the router so literal paths such as
# programs/full/ and program-assignments/assign-group/ win over <pk> routes.
urlpatterns = [
    path('checkout/', CheckoutView.as_view()),
    path('today/', cav.TodayView.as_view()),
    path('today/start/', cav.StartWorkoutView.as_view()),
    path('today/finish/<int:pk>/', cav.FinishWorkoutView.as_view()),
    path('history/', cav.HistoryView.as_view()),
    path('schedule/', cav.ScheduleView.as_view()),
    path('coach/context/', cav.CoachContextView.as_view()),
    path('coach/assignments/', cav.CoachAssignmentListView.as_view()),
    path('athletes/', cav.AthleteListView.as_view()),
    path('athletes/<int:pk>/', cav.AthleteDetailView.as_view()),
    path('programs/full/', cav.ProgramFullListView.as_view()),
    path('programs/<int:pk>/full/', cav.ProgramFullDetailView.as_view()),
    path('program-assignments/assign-group/', cav.AssignGroupView.as_view()),
    path('', include(router.urls)),
]