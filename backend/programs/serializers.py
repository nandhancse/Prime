from django.db import transaction
from django.db.models import Q
from rest_framework import serializers

from exercises.models import Exercise
from exercises.serializers import ExerciseSerializer
from .models import ProgramDay, ProgramExercise, WorkoutProgram


def save_ordered_children(relation, items, serializer, match=None):
    existing = {item.pk: item for item in relation.all()}
    retained = set()
    updates = []
    for order, data in enumerate(items):
        data = dict(data)
        data.setdefault('order', order)
        identifier = data.pop('id', None)
        instance = existing.get(identifier)
        if identifier is not None and instance is None:
            raise serializers.ValidationError('A nested item does not belong to its parent.')
        if identifier is None and match:
            instance = match(existing.values(), data)
        if instance:
            if instance.pk in retained:
                raise serializers.ValidationError('A nested item was supplied more than once.')
            retained.add(instance.pk)
        updates.append((instance, data))

    relation.exclude(pk__in=retained).delete()
    occupied = {existing[pk].order for pk in retained} | {data['order'] for _, data in updates}
    temporary_orders = (order for order in range(32768) if order not in occupied)
    for instance, data in updates:
        if instance and instance.order != data['order']:
            temporary_order = next(temporary_orders, None)
            if temporary_order is None:
                raise serializers.ValidationError('Too many ordered items to move at once.')
            relation.filter(pk=instance.pk).update(order=temporary_order)
    for instance, data in updates:
        if instance:
            serializer.update(instance, data)
        else:
            serializer.create({relation.field.name: relation.instance, **data})


class AvailableExerciseField(serializers.PrimaryKeyRelatedField):
    def get_queryset(self):
        request = self.context.get('request')
        visible = Q(is_custom=False)
        if request and request.user.is_authenticated:
            visible |= Q(created_by_id=request.user.pk)
        return Exercise.objects.filter(visible)


class ProgramExerciseSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(required=False, allow_null=True, min_value=1, max_value=2**63 - 1)
    exercise = ExerciseSerializer(read_only=True)
    exercise_id = AvailableExerciseField(
        source='exercise',
        write_only=True,
    )

    class Meta:
        model = ProgramExercise
        fields = [
            'id',
            'exercise',
            'exercise_id',
            'order',
            'target_sets',
            'target_reps_min',
            'target_reps_max',
            'target_weight',
            'rest_seconds',
            'slot_key',
            'notes',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['created_at', 'updated_at']

    def validate(self, attrs):
        if not self.instance and attrs.get('id') is not None and not {'target_reps_min', 'target_reps_max'} <= attrs.keys():
            return attrs
        minimum = attrs.get(
            'target_reps_min',
            getattr(self.instance, 'target_reps_min', 8),
        )
        maximum = attrs.get(
            'target_reps_max',
            getattr(self.instance, 'target_reps_max', 12),
        )
        if minimum is not None and maximum is not None and maximum < minimum:
            raise serializers.ValidationError(
                {'target_reps_max': 'Maximum reps must be greater than or equal to minimum reps.'}
            )
        return attrs

    def create(self, validated_data):
        validated_data.pop('id', None)
        self.validate(validated_data)
        return super().create(validated_data)

    def update(self, instance, validated_data):
        validated_data.pop('id', None)
        minimum = validated_data.get('target_reps_min', instance.target_reps_min)
        maximum = validated_data.get('target_reps_max', instance.target_reps_max)
        if maximum < minimum:
            raise serializers.ValidationError({'target_reps_max': 'Maximum reps must be greater than or equal to minimum reps.'})
        return super().update(instance, validated_data)


class ProgramDaySerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(required=False, allow_null=True, min_value=1, max_value=2**63 - 1)
    exercises = ProgramExerciseSerializer(many=True, required=False)
    day_of_week_display = serializers.CharField(
        source='get_day_of_week_display',
        read_only=True,
    )

    class Meta:
        model = ProgramDay
        fields = [
            'id',
            'name',
            'day_of_week',
            'day_of_week_display',
            'repeat_from_weekday',
            'order',
            'is_rest_day',
            'exercises',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['created_at', 'updated_at']

    def validate_name(self, value):
        name = value.strip()
        if not name:
            raise serializers.ValidationError('Workout day name is required.')
        return name

    def validate(self, attrs):
        is_rest_day = attrs.get(
            'is_rest_day',
            getattr(self.instance, 'is_rest_day', False),
        )
        exercises = attrs.get('exercises')
        repeat_from = attrs.get('repeat_from_weekday')
        weekday = attrs.get('day_of_week', getattr(self.instance, 'day_of_week', None))
        if repeat_from and (is_rest_day or not weekday or weekday in (repeat_from, ProgramDay.DayOfWeek.FLEXIBLE)):
            raise serializers.ValidationError({'repeat_from_weekday': 'A repeat needs two different scheduled workout days.'})
        if exercises is None and self.instance and is_rest_day and self.instance.exercises.exists():
            raise serializers.ValidationError({'exercises': 'Remove the exercises before making this a rest day.'})
        if is_rest_day and exercises:
            raise serializers.ValidationError(
                {'exercises': 'Rest days cannot contain exercises.'}
            )
        return attrs

    def validate_exercises(self, items):
        orders = [item.get('order', index) for index, item in enumerate(items)]
        if len(orders) != len(set(orders)):
            raise serializers.ValidationError('Exercise order values must be unique.')
        exercises = [item['exercise'].pk for item in items if 'exercise' in item]
        if len(exercises) != len(set(exercises)):
            raise serializers.ValidationError('An exercise can only appear once per workout day.')
        if len(exercises) != len(items):
            raise serializers.ValidationError('Each planned exercise requires an exercise ID.')
        return items

    @transaction.atomic
    def create(self, validated_data):
        exercise_data = validated_data.pop('exercises', [])
        validated_data.pop('id', None)
        if 'name' not in validated_data:
            raise serializers.ValidationError({'name': 'Workout day name is required.'})
        day = ProgramDay.objects.create(**validated_data)
        self._replace_exercises(day, exercise_data)
        return day

    @transaction.atomic
    def update(self, instance, validated_data):
        exercise_data = validated_data.pop('exercises', None)
        validated_data.pop('id', None)
        for field, value in validated_data.items():
            setattr(instance, field, value)
        if instance.is_rest_day and (exercise_data or (exercise_data is None and instance.exercises.exists())):
            raise serializers.ValidationError({'exercises': 'Rest days cannot contain exercises.'})
        instance.save()
        if exercise_data is not None:
            self._replace_exercises(instance, exercise_data)
        return instance

    def _replace_exercises(self, day, exercise_data):
        def match_exercise(existing, data):
            return next((item for item in existing if item.exercise_id == data['exercise'].pk), None)

        existing = {item.pk: item.exercise_id for item in day.exercises.all()}
        for data in exercise_data:
            if data.get('id') is not None and existing.get(data['id']) != data['exercise'].pk:
                raise serializers.ValidationError({'exercises': 'The planned exercise ID does not match this exercise.'})
        save_ordered_children(
            day.exercises, exercise_data, ProgramExerciseSerializer(context=self.context), match_exercise,
        )


class WorkoutProgramSerializer(serializers.ModelSerializer):
    days = ProgramDaySerializer(many=True, required=False)
    day_count = serializers.IntegerField(source='days.count', read_only=True)

    class Meta:
        model = WorkoutProgram
        fields = [
            'id',
            'name',
            'description',
            'is_active',
            'day_count',
            'days',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['created_at', 'updated_at']

    def validate_name(self, value):
        name = value.strip()
        if not name:
            raise serializers.ValidationError('Program name is required.')

        request = self.context.get('request')
        if request and request.user.is_authenticated:
            duplicate = WorkoutProgram.objects.filter(
                user=request.user,
                name__iexact=name,
            )
            if self.instance:
                duplicate = duplicate.exclude(pk=self.instance.pk)
            if duplicate.exists():
                raise serializers.ValidationError(
                    'You already have a workout program with this name.'
                )
        return name

    def validate_days(self, days):
        orders = [day.get('order', index) for index, day in enumerate(days)]
        if len(orders) != len(set(orders)):
            raise serializers.ValidationError('Workout day order values must be unique.')
        repeated_sources = set()
        for repeat in days:
            repeat_from = repeat.get('repeat_from_weekday')
            if not repeat_from:
                continue
            sources = [day for day in days if day.get('day_of_week') == repeat_from]
            destinations = [day for day in days if day.get('day_of_week') == repeat['day_of_week']]
            if (len(sources) != 1 or len(destinations) != 1 or repeat_from in repeated_sources
                    or sources[0].get('is_rest_day') or sources[0].get('repeat_from_weekday')):
                raise serializers.ValidationError('Choose one scheduled workout to repeat on one other weekday.')
            repeated_sources.add(repeat_from)
        return days

    @transaction.atomic
    def create(self, validated_data):
        days_data = validated_data.pop('days', [])
        program = WorkoutProgram.objects.create(**validated_data)
        self._save_days(program, days_data)
        return program

    @transaction.atomic
    def update(self, instance, validated_data):
        days_data = validated_data.pop('days', None)
        for field, value in validated_data.items():
            setattr(instance, field, value)
        instance.save()
        if days_data is not None:
            self._save_days(instance, days_data)
        return instance

    def _save_days(self, program, days_data):
        def match_day(existing, data):
            candidates = [day for day in existing if day.name == data.get('name')]
            return candidates[0] if len(candidates) == 1 else None

        # Older Android builds omit all nested IDs.
        legacy_match = match_day if not any('id' in day for day in days_data) else None
        save_ordered_children(program.days, days_data, ProgramDaySerializer(context=self.context), legacy_match)
