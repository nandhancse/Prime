import re
import secrets
from collections.abc import Mapping

from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from exercises.models import Equipment, Exercise, MuscleGroup

from .models import ProgramShare, WorkoutProgram
from .serializers import WorkoutProgramSerializer


def share_snapshot(program):
    days = []
    program_days = list(program.days.all())
    for day in program_days:
        exercises = []
        for plan in day.exercises.all():
            exercise = plan.exercise
            item = {
                'name': exercise.name,
                'sets': plan.target_sets,
                'reps_min': plan.target_reps_min,
                'reps_max': plan.target_reps_max,
                'rest_seconds': plan.rest_seconds,
                'slot_key': plan.slot_key,
            }
            if exercise.is_custom:
                if exercise.created_by_id != program.user_id:
                    raise ValidationError('Remove the unavailable exercise before sharing this program.')
                item['custom'] = {
                    'primary_muscle_id': exercise.primary_muscle_id,
                    'equipment_id': exercise.equipment_id,
                    'load_type': exercise.load_type,
                }
            else:
                item['catalog_id'] = exercise.pk
            exercises.append(item)
        snapshot = {'name': day.name, 'day_of_week': day.day_of_week, 'is_rest_day': day.is_rest_day, 'exercises': exercises}
        if day.repeat_from_weekday and not day.is_rest_day and day.day_of_week not in (day.repeat_from_weekday, 'flexible'):
            sources = [source for source in program_days if source.day_of_week == day.repeat_from_weekday]
            destinations = [other for other in program_days if other.day_of_week == day.day_of_week]
            repeats = [other for other in program_days if other.repeat_from_weekday == day.repeat_from_weekday]
            if len(sources) == len(destinations) == len(repeats) == 1 and not (sources[0].is_rest_day or sources[0].repeat_from_weekday):
                snapshot['repeat_from_weekday'] = day.repeat_from_weekday
        days.append(snapshot)
    return {'name': program.name, 'days': days}


def active_share(data):
    code = data.get('code') if isinstance(data, Mapping) else None
    normalized = re.sub(r'[\s-]+', '', code).upper() if isinstance(code, str) and len(code) <= 64 else ''
    if not re.fullmatch(r'[2-9A-HJKMNP-Z]{16}', normalized):
        raise ValidationError({'code': 'Enter the 16-character share code.'})
    share = ProgramShare.objects.filter(code=normalized, expires_at__gt=timezone.now()).first()
    if share is None:
        raise NotFound('This share code has expired, was revoked, or could not be found.')
    return share


def shared_preview(snapshot):
    days = [
        {
            **{key: day[key] for key in ('name', 'day_of_week', 'is_rest_day')},
            'exercises': [{key: item[key] for key in ('name', 'sets', 'reps_min', 'reps_max', 'rest_seconds')}
                          for item in day['exercises']],
        }
        for day in snapshot['days']
    ]
    return {'name': snapshot['name'], 'days': days}


def available_name(queryset, name, limit):
    yield name
    for number in range(2, queryset.count() + 2):
        suffix = f' ({number})'
        yield f'{name[:limit - len(suffix)]}{suffix}'


def import_custom_exercise(user, name, fields, used):
    if not MuscleGroup.objects.filter(pk=fields['primary_muscle_id']).exists() or not Equipment.objects.filter(pk=fields['equipment_id']).exists():
        raise ValidationError(f'{name} uses an exercise category that is no longer available.')
    custom = Exercise.objects.filter(created_by=user, is_custom=True)
    for candidate in available_name(custom, name, 140):
        existing = custom.filter(name__iexact=candidate).first()
        if existing is None:
            existing, _ = Exercise.objects.get_or_create(
                created_by=user, is_custom=True, name=candidate, defaults={**fields, 'slug': secrets.token_hex(16)},
            )
        if existing.pk not in used and all(getattr(existing, field) == value for field, value in fields.items()):
            return existing.pk
    raise ValidationError(f'A free name could not be found for {name}.')


def import_program(share, request):
    snapshot = share.snapshot
    user = request.user
    custom_ids = {}
    days = []
    for day in snapshot['days']:
        exercises = []
        for item in day['exercises']:
            exercise_id = item.get('catalog_id')
            if 'custom' in item:
                identity = (item['name'], *sorted(item['custom'].items()))
                if identity not in custom_ids:
                    custom_ids[identity] = import_custom_exercise(user, item['name'], item['custom'], custom_ids.values())
                exercise_id = custom_ids[identity]
            elif not Exercise.objects.filter(pk=exercise_id, is_custom=False).exists():
                raise ValidationError(f"{item['name']} is no longer in the exercise library.")
            exercises.append({
                'exercise_id': exercise_id,
                'target_sets': item['sets'],
                'target_reps_min': item['reps_min'],
                'target_reps_max': item['reps_max'],
                'rest_seconds': item['rest_seconds'],
                'slot_key': item['slot_key'],
            })
        days.append({**day, 'exercises': exercises})

    programs = WorkoutProgram.objects.filter(user=user)
    name = next(candidate for candidate in available_name(programs, snapshot['name'], 120)
                if not programs.filter(name__iexact=candidate).exists())
    serializer = WorkoutProgramSerializer(data={'name': name, 'days': days}, context={'request': request})
    serializer.is_valid(raise_exception=True)
    serializer.save(user=user)
    return serializer.data
