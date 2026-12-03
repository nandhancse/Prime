from django.db import transaction
from django.db.models import Max
from django.shortcuts import get_object_or_404
from rest_framework import generics, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from tracking.workout_calendar import record_schedule

from .models import ProgramDay, ProgramExercise, WorkoutProgram
from .serializers import (
    ProgramDaySerializer,
    ProgramExerciseSerializer,
    WorkoutProgramSerializer,
)


class ProgramWriteLock:
    def lock_owner(self):
        self.request.user.__class__.objects.select_for_update(no_key=True).get(pk=self.request.user.pk)

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        self.lock_owner()
        response = super().create(request, *args, **kwargs)
        record_schedule(request.user)
        return response

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        self.lock_owner()
        response = super().update(request, *args, **kwargs)
        record_schedule(request.user)
        return response

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        self.lock_owner()
        response = super().destroy(request, *args, **kwargs)
        record_schedule(request.user)
        return response


def ordered_fields(siblings, serializer, **unique_fields):
    instance = serializer.instance
    if instance:
        siblings = siblings.exclude(pk=instance.pk)
    order = serializer.validated_data.get('order', getattr(instance, 'order', None))
    if order is None:
        maximum = siblings.aggregate(last=Max('order'))['last']
        order = 0 if maximum is None else maximum + 1
    if order > 32767 or siblings.filter(order=order).exists():
        raise ValidationError({'order': 'Choose an unused order between 0 and 32767.'})
    for field, value in unique_fields.items():
        value = serializer.validated_data.get(field, value)
        if siblings.filter(**{field: value}).exists():
            raise ValidationError({f'{field}_id': 'This exercise is already on this workout day.'})
    return {'order': order}


class WorkoutProgramViewSet(ProgramWriteLock, viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = WorkoutProgramSerializer

    def get_queryset(self):
        return WorkoutProgram.objects.filter(user=self.request.user).prefetch_related(
            'days__exercises__exercise__primary_muscle',
            'days__exercises__exercise__equipment',
            'days__exercises__exercise__secondary_muscles',
        )

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    @action(detail=True, methods=['post'])
    @transaction.atomic
    def activate(self, request, pk=None):
        self.lock_owner()
        program = self.get_object()
        program.activate()
        record_schedule(request.user)
        return Response(self.get_serializer(program).data)


class ProgramDayListCreateView(ProgramWriteLock, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProgramDaySerializer

    def get_program(self):
        return get_object_or_404(
            WorkoutProgram,
            pk=self.kwargs['program_id'],
            user=self.request.user,
        )

    def get_queryset(self):
        return ProgramDay.objects.filter(program=self.get_program()).prefetch_related(
            'exercises__exercise__primary_muscle',
            'exercises__exercise__equipment',
            'exercises__exercise__secondary_muscles',
        )

    def perform_create(self, serializer):
        program = self.get_program()
        serializer.save(program=program, **ordered_fields(program.days.all(), serializer))


class ProgramDayDetailView(ProgramWriteLock, generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProgramDaySerializer

    def get_queryset(self):
        return ProgramDay.objects.filter(
            program__user=self.request.user
        ).prefetch_related(
            'exercises__exercise__primary_muscle',
            'exercises__exercise__equipment',
            'exercises__exercise__secondary_muscles',
        )

    def perform_update(self, serializer):
        serializer.save(**ordered_fields(serializer.instance.program.days.all(), serializer))


class ProgramExerciseCreateView(ProgramWriteLock, generics.CreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProgramExerciseSerializer

    def perform_create(self, serializer):
        day = get_object_or_404(
            ProgramDay,
            pk=self.kwargs['day_id'],
            program__user=self.request.user,
        )
        if day.is_rest_day:
            raise ValidationError({'program_day': 'Rest days cannot contain exercises.'})
        fields = ordered_fields(day.exercises.all(), serializer, exercise=None)
        serializer.save(program_day=day, **fields)


class ProgramExerciseDetailView(ProgramWriteLock, generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProgramExerciseSerializer

    def get_queryset(self):
        return ProgramExercise.objects.filter(
            program_day__program__user=self.request.user
        ).select_related('exercise__primary_muscle', 'exercise__equipment').prefetch_related(
            'exercise__secondary_muscles'
        )

    def perform_update(self, serializer):
        exercise = serializer.instance
        serializer.save(**ordered_fields(exercise.program_day.exercises.all(), serializer, exercise=exercise.exercise_id))
