from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    BodyMeasurementViewSet,
    BodyProgressView,
    DashboardAnalyticsView,
    LeaderboardView,
    PersonalRecordViewSet,
    StreakSummaryView,
    TrainingProgressView,
    XPSummaryView,
)


router = DefaultRouter()
router.register('records', PersonalRecordViewSet, basename='personal-record')
router.register(
    'progress/measurements',
    BodyMeasurementViewSet,
    basename='body-measurement',
)

urlpatterns = [
    path('analytics/dashboard/', DashboardAnalyticsView.as_view(), name='dashboard-analytics'),
    path('analytics/xp/', XPSummaryView.as_view(), name='xp-summary'),
    path('analytics/streak/', StreakSummaryView.as_view(), name='streak-summary'),
    path('progress/training/', TrainingProgressView.as_view(), name='training-progress'),
    path('progress/body/', BodyProgressView.as_view(), name='body-progress'),
    path('leaderboard/', LeaderboardView.as_view(), name='leaderboard'),
    path('', include(router.urls)),
]
