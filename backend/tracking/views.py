from collections import Counter
from calendar import monthrange
from datetime import date, timedelta
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import serializers, status, viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import ValidationError
from rest_framework.fields import DateField
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import UserProfile
from exercises.models import Exercise
from programs.models import WorkoutProgram
from programs.serializers import WorkoutProgramSerializer
from workouts.models import WorkoutSession
from workouts.serializers import WorkoutSessionSerializer

from .models import BodyMeasurement, PersonalRecord, SkippedWorkout
from .leaderboard import PERIODS, leaderboard
from .progression import TRAINING_RANGES, body_progress, training_progress
from .serializers import (
    BodyMeasurementSerializer,
    PersonalRecordSerializer,
    XPTransactionSerializer,
)
from .services import award_measurement_xp, calculate_streak, get_xp_summary
from .workout_calendar import active_schedule, calendar_days, scheduled_days


class WorkoutCalendarView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        today = timezone.localdate()
        month = request.query_params.get('month', today.isoformat()[:7])
        try:
            start = date.fromisoformat(f'{month}-01')
            if not 1900 <= start.year <= 9998:
                raise ValueError
        except ValueError as error:
            raise ValidationError({'month': 'Choose a month in YYYY-MM format.'}) from error
        end = start.replace(day=monthrange(start.year, start.month)[1])
        schedule = active_schedule(request.user)
        days = calendar_days(request.user, start, end, schedule)
        today_entry = days[today.day - 1] if start <= today <= end else calendar_days(request.user, today, today, schedule)[0]
        return Response({'today': today_entry, 'schedule': schedule, 'days': days})


class SkipTodayView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        user = request.user
        user.__class__.objects.select_for_update(no_key=True).get(pk=user.pk)
        today = timezone.localdate()
        entry = calendar_days(user, today, today, active_schedule(user))[0]
        if entry['plan_status'] == 'skipped':
            return Response(entry)
        if entry['plan_status'] != 'scheduled':
            raise ValidationError('There is no unfinished scheduled workout to skip today.')
        if WorkoutSession.objects.filter(user=user, status=WorkoutSession.Status.IN_PROGRESS).exists():
            raise ValidationError('Finish or cancel the workout in progress first.')
        SkippedWorkout.objects.update_or_create(user=user, date=today, defaults={'workout_name': entry['name']})
        return Response({**entry, 'status': 'completed' if entry['workouts'] else 'skipped', 'plan_status': 'skipped'})

    @transaction.atomic
    def delete(self, request):
        user = request.user
        user.__class__.objects.select_for_update(no_key=True).get(pk=user.pk)
        SkippedWorkout.objects.filter(user=user, date=timezone.localdate()).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PersonalRecordViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = PersonalRecordSerializer

    def get_queryset(self):
        queryset = PersonalRecord.objects.filter(user=self.request.user).select_related(
            'exercise',
            'workout_session',
        )
        search = self.request.query_params.get('search', '').strip()
        exercise_id = self.request.query_params.get('exercise', '').strip()
        if search:
            queryset = queryset.filter(exercise_name__icontains=search)
        if exercise_id.isdigit():
            queryset = queryset.filter(exercise_id=exercise_id)
        return queryset


class BodyMeasurementViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = BodyMeasurementSerializer

    def get_queryset(self):
        queryset = BodyMeasurement.objects.filter(user=self.request.user)
        start = self.request.query_params.get('start')
        end = self.request.query_params.get('end')
        if start:
            queryset = queryset.filter(date__gte=DateField().run_validation(start))
        if end:
            queryset = queryset.filter(date__lte=DateField().run_validation(end))
        return queryset

    def perform_create(self, serializer):
        try:
            with transaction.atomic():
                measurement = serializer.save(user=self.request.user)
                award_measurement_xp(measurement)
        except IntegrityError as error:
            self.raise_duplicate_measurement(serializer.validated_data['date'], error)

    def perform_update(self, serializer):
        try:
            with transaction.atomic():
                serializer.save()
        except IntegrityError as error:
            date = serializer.validated_data.get('date', serializer.instance.date)
            self.raise_duplicate_measurement(date, error, exclude_pk=serializer.instance.pk)

    def raise_duplicate_measurement(self, date, error, exclude_pk=None):
        if BodyMeasurement.objects.filter(user=self.request.user, date=date).exclude(pk=exclude_pk).exists():
            raise ValidationError({'date': 'You already have a measurement for this date.'}) from error
        raise error


class XPSummaryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        summary = get_xp_summary(request.user)
        summary['recent_transactions'] = XPTransactionSerializer(
            summary['recent_transactions'],
            many=True,
        ).data
        return Response(summary)


class StreakSummaryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(calculate_streak(request.user))


class TrainingProgressQuery(serializers.Serializer):
    program = serializers.CharField(default='active', max_length=19)
    day = serializers.IntegerField(required=False, min_value=1, max_value=2**63 - 1)
    exercise = serializers.CharField(required=False, max_length=147)
    range = serializers.ChoiceField(choices=TRAINING_RANGES, default='4w')

    def validate_program(self, value):
        if value not in ('active', 'all') and (not value.isascii() or not value.isdecimal() or not 1 <= int(value) < 2**63):
            raise ValidationError('Choose Active program, All workouts or a program.')
        return value


class TrainingProgressView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        query = TrainingProgressQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        values = query.validated_data
        report = training_progress(
            request.user, program=values['program'], day=values.get('day'),
            exercise=values.get('exercise'), period=values['range'],
        )
        if report is None:
            raise ValidationError({'detail': 'This selection is not available in your workout history.'})
        return Response(report)


class LeaderboardView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        period = serializers.ChoiceField(choices=PERIODS).run_validation(request.query_params.get('period', 'weekly'))
        return Response(leaderboard(request.user, period))


class BodyProgressView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        profile, _ = UserProfile.objects.get_or_create(user=request.user)
        return Response(body_progress(profile))


class DashboardAnalyticsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        profile, _ = UserProfile.objects.get_or_create(user=user)
        today = timezone.localdate()
        week_start = today - timedelta(days=today.weekday())
        week_end = week_start + timedelta(days=6)

        weekly_sessions = list(
            WorkoutSession.objects.filter(
                user=user,
                status=WorkoutSession.Status.COMPLETED,
                completed_at__date__range=(week_start, week_end),
            ).prefetch_related('exercises__sets')
        )
        weekly_sets = [
            workout_set
            for session in weekly_sessions
            for exercise in session.exercises.all()
            for workout_set in exercise.sets.all()
            if workout_set.is_completed and workout_set.reps > 0
        ]
        muscle_distribution = Counter(
            exercise.primary_muscle_name or 'Other'
            for session in weekly_sessions
            for exercise in session.exercises.all()
            for workout_set in exercise.sets.all()
            if workout_set.is_completed and workout_set.reps > 0
        )
        total_volume = sum(
            (
                workout_set.weight * workout_set.reps
                for session in weekly_sessions
                for exercise in session.exercises.all()
                if exercise.load_type not in {Exercise.LoadType.BODYWEIGHT, Exercise.LoadType.ASSISTED}
                for workout_set in exercise.sets.all()
                if workout_set.is_completed
            ),
            Decimal('0'),
        )

        recent_workouts = WorkoutSession.objects.filter(
            user=user,
            status=WorkoutSession.Status.COMPLETED,
        ).select_related('program', 'program_day').prefetch_related(
            'exercises__sets',
            'personal_records',
        )[:3]
        active_workout = WorkoutSession.objects.filter(
            user=user,
            status=WorkoutSession.Status.IN_PROGRESS,
        ).select_related('program', 'program_day').prefetch_related('exercises__sets').first()
        active_program = WorkoutProgram.objects.filter(
            user=user,
            is_active=True,
        ).prefetch_related(
            'days__exercises__exercise__primary_muscle',
            'days__exercises__exercise__equipment',
            'days__exercises__exercise__secondary_muscles',
        ).first()
        last_program_day = None
        if active_program:
            last_program_day = WorkoutSession.objects.filter(
                user=user, program=active_program, status=WorkoutSession.Status.COMPLETED,
                program_day__isnull=False,
            ).order_by('-completed_at', '-id').values_list('program_day_id', flat=True).first()

        measurements = list(BodyMeasurement.objects.filter(user=user)[:2])
        latest_weight = measurements[0].body_weight_kg if measurements else profile.current_weight_kg
        weight_change = None
        if len(measurements) == 2:
            weight_change = float(measurements[0].body_weight_kg - measurements[1].body_weight_kg)

        recent_records = PersonalRecord.objects.filter(user=user).select_related(
            'exercise',
            'workout_session',
        )[:5]
        xp = get_xp_summary(user)
        today_workout = calendar_days(user, today, today, scheduled_days(active_program))[0]

        return Response({
            'today_workout': today_workout,
            'user_summary': {
                'display_name': profile.display_name or user.username,
                'weekly_workout_target': profile.weekly_workout_target,
                'weekly_workouts_completed': len(weekly_sessions),
                'preferred_weight_unit': profile.preferred_weight_unit,
                **calculate_streak(user),
                'xp': {
                    key: value for key, value in xp.items()
                    if key != 'recent_transactions'
                },
            },
            'active_program': (
                WorkoutProgramSerializer(active_program, context={'request': request}).data
                if active_program else None
            ),
            'has_programs': bool(active_program) or WorkoutProgram.objects.filter(user=user).exists(),
            'active_workout': (
                WorkoutSessionSerializer(active_workout, context={'request': request}).data
                if active_workout else None
            ),
            'last_completed_program_day_id': last_program_day,
            'recent_workouts': WorkoutSessionSerializer(
                recent_workouts,
                many=True,
                context={'request': request},
            ).data,
            'weekly_summary': {
                'workouts_completed': len(weekly_sessions),
                'completed_sets': len(weekly_sets),
                'total_volume': float(total_volume),
                'training_duration_seconds': sum(
                    session.duration_seconds for session in weekly_sessions
                ),
                'muscle_group_distribution': [
                    {'name': name, 'sets': count}
                    for name, count in muscle_distribution.most_common()
                ],
            },
            'progress_summary': {
                'body': body_progress(profile),
                'latest_body_weight_kg': float(latest_weight) if latest_weight is not None else None,
                'weight_change_kg': weight_change,
                'recent_records': PersonalRecordSerializer(recent_records, many=True).data,
            },
        }, status=status.HTTP_200_OK)
