from calendar import monthrange
from datetime import timedelta
from decimal import Decimal, ROUND_HALF_UP

from django.db.models import Count, Exists, OuterRef, Prefetch, Q
from django.utils import timezone

from exercises.models import Exercise
from programs.models import ProgramDay, ProgramExercise, WorkoutProgram
from workouts.models import WorkoutExercise, WorkoutSession, WorkoutSet

from .models import BodyMeasurement, PersonalRecord


TRAINING_RANGES = ('4w', '3m', '6m', 'all')


def range_start(period, today):
    if period == 'all':
        return None
    if period == '4w':
        return today - timedelta(days=27)
    months = 3 if period == '3m' else 6
    year, month = divmod(today.year * 12 + today.month - 1 - months, 12)
    month += 1
    return today.replace(year=year, month=month, day=min(today.day, monthrange(year, month)[1]))


def estimated_strength(weight, reps):
    if weight <= 0 or not 1 <= reps <= 12:
        return None
    estimate = weight if reps == 1 else weight * (1 + Decimal(reps) / 30)
    return estimate.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)


def performance(load_type, sets):
    weights = [entry['weight_kg'] for entry in sets]
    positive = [value for value in weights if value > 0]
    weighted = load_type == Exercise.LoadType.WEIGHTED
    estimates = [
        estimated_strength(entry['weight_kg'], entry['reps']) for entry in sets
    ] if weighted else []
    return {
        'sets': sets,
        'set_count': len(sets),
        'total_reps': sum(entry['reps'] for entry in sets),
        'working_weight_kg': min(weights) if load_type == Exercise.LoadType.ASSISTED else max(positive, default=None),
        'volume_kg': sum(entry['weight_kg'] * entry['reps'] for entry in sets) if weighted and positive else None,
        'estimated_1rm_kg': max((value for value in estimates if value is not None), default=None),
    }


def compare_performance(latest, previous):
    if not previous:
        return []
    if latest['load_type'] != previous['load_type']:
        return ['load_type_changed']
    signals = []
    lower = False

    def compare(key, signal, direction=1):
        nonlocal lower
        new, old = latest[key], previous[key]
        if new is not None and old is not None:
            if (new - old) * direction > 0:
                signals.append(signal)
            elif (new - old) * direction < 0:
                lower = True

    if latest['load_type'] == Exercise.LoadType.ASSISTED:
        compare('working_weight_kg', 'assistance_reduced', -1)
    else:
        compare('working_weight_kg', 'weight_increased')
    compare('set_count', 'sets_increased')
    compare('volume_kg', 'volume_increased')
    compare('estimated_1rm_kg', 'estimated_strength_increased')

    # Compare the same set positions at the same load. Extra sets count toward
    # volume and set count without inflating the comparison of matching sets.
    previous_sets = {entry['number']: entry for entry in previous['sets']}
    comparable = [
        (entry['reps'], previous_sets[entry['number']]['reps'])
        for entry in latest['sets']
        if entry['number'] in previous_sets
        and entry['weight_kg'] == previous_sets[entry['number']]['weight_kg']
        and entry['is_extra'] == previous_sets[entry['number']]['is_extra']
    ]
    if comparable:
        difference = sum(new - old for new, old in comparable)
        if difference > 0:
            signals.append('reps_increased')
        elif difference < 0:
            lower = True
    return signals or (['reduced'] if lower else ['maintained'])


def recommend_progress(latest, target_sets, reps_min, reps_max):
    if not latest or not target_sets:
        return None
    target = {'target_sets': target_sets, 'reps_min': reps_min, 'reps_max': reps_max}
    working = [entry for entry in latest['sets'] if not entry['is_extra']][:target_sets]
    if latest['load_type'] == Exercise.LoadType.WEIGHTED and any(entry['weight_kg'] <= 0 for entry in working):
        return {**target, 'kind': 'log_weight'}
    if len(working) < target_sets:
        return {**target, 'kind': 'finish_working_sets'}
    if len({entry['weight_kg'] for entry in working}) > 1:
        return {**target, 'kind': 'compare_matching_sets'}
    if any(entry['reps'] < reps_max for entry in working):
        return {**target, 'kind': 'build_reps'}
    if latest['load_type'] == Exercise.LoadType.ASSISTED and working[0]['weight_kg'] > 0:
        return {**target, 'kind': 'consider_less_assistance'}
    if latest['load_type'] == Exercise.LoadType.WEIGHTED:
        return {**target, 'kind': 'consider_more_weight'}
    return {**target, 'kind': 'consider_harder_variation'}


def body_progress(profile, measurement_query=None):
    measurements = measurement_query if measurement_query is not None else BodyMeasurement.objects.filter(user=profile.user)
    measurements = measurements.filter(body_weight_kg__range=(20, 500))
    latest = measurements.first()
    baseline = profile.starting_weight_kg
    if baseline is None:
        first = measurements.last()
        baseline = first.body_weight_kg if first else profile.current_weight_kg
    current = latest.body_weight_kg if latest else profile.current_weight_kg
    baseline = baseline if baseline is not None and 20 <= baseline <= 500 else None
    current = current if current is not None and 20 <= current <= 500 else None
    target = profile.target_weight_kg if profile.primary_fitness_goal in {'muscle_gain', 'fat_loss'} else None
    change = current - baseline if current is not None and baseline is not None else None
    percent = None
    if target is not None and change is not None:
        difference = target - baseline
        percent = max(0, min(100, round(change * 100 / difference))) if difference else (100 if current == target else None)
    return {
        'goal': profile.primary_fitness_goal,
        'starting_kg': baseline,
        'latest_kg': current,
        'latest_date': latest.date if latest else None,
        'target_kg': target,
        'change_kg': change,
        'target_percentage': percent,
    }


def exercise_identity(exercise_key, exercise_id, name):
    return str(exercise_key or exercise_id) if exercise_key or exercise_id else f'legacy:{name}'


def training_progress(user, *, program, day, exercise, period):
    history = WorkoutSession.objects.filter(
        user=user, status=WorkoutSession.Status.COMPLETED, completed_at__isnull=False,
    )
    current_programs = list(WorkoutProgram.objects.filter(user=user).values('id', 'name', 'is_active'))
    programs = {item['id']: item['name'] for item in current_programs}
    for key, label in history.exclude(program_key=None).order_by('-completed_at').values_list('program_key', 'program_name'):
        programs.setdefault(key, label or 'Archived program')
    active_id = next((item['id'] for item in current_programs if item['is_active']), None)
    program_id = active_id if program == 'active' else (int(program) if program != 'all' else None)
    if program_id and program_id not in programs:
        return None
    if program_id:
        history = history.filter(Q(program_key=program_id) | Q(program_id=program_id))

    days = ProgramDay.objects.filter(program__user=user, is_rest_day=False)
    if program_id:
        days = days.filter(program_id=program_id)
    day_options = {
        row['id']: {'id': row['id'], 'name': row['name'], 'program_name': row['program__name']}
        for row in days.values('id', 'name', 'program__name')
    }
    for key, label, program_label in history.exclude(day_key=None).order_by('-completed_at').values_list('day_key', 'name', 'program_name'):
        day_options.setdefault(key, {'id': key, 'name': label, 'program_name': program_label})
    if day:
        if day not in day_options:
            return None
        history = history.filter(Q(day_key=day) | Q(program_day_id=day))
    start = range_start(period, timezone.localdate())
    if start:
        history = history.filter(completed_at__date__gte=start)

    rows = WorkoutExercise.objects.filter(workout_session__in=history).filter(Exists(
        WorkoutSet.objects.filter(workout_exercise_id=OuterRef('pk'), is_completed=True, reps__gt=0),
    ))
    options = {}
    for saved_key, foreign_key, name in rows.order_by('-workout_session__completed_at', '-id').values_list(
        'exercise_key', 'exercise_id', 'exercise_name',
    ).distinct():
        options.setdefault(exercise_identity(saved_key, foreign_key, name), name)
    options = dict(sorted(options.items(), key=lambda item: (item[1].casefold(), item[0])))
    exercise = exercise or next(iter(options), '')
    if exercise and exercise not in options:
        return None

    if exercise.startswith('legacy:'):
        rows = rows.filter(exercise_key=None, exercise_id=None, exercise_name=options[exercise])
    elif exercise:
        rows = rows.filter(Q(exercise_key=int(exercise)) | Q(exercise_id=int(exercise)))
    else:
        rows = rows.none()
    rows = rows.select_related('workout_session').annotate(
        planned_count=Count('sets', filter=Q(sets__is_extra=False), distinct=True),
    ).prefetch_related(Prefetch(
        'sets',
        queryset=WorkoutSet.objects.filter(is_completed=True, reps__gt=0).order_by('set_number'),
        to_attr='working_sets',
    )).order_by('workout_session__completed_at', 'workout_session_id', 'id').distinct()
    series = []
    last_row = None
    for row in rows:
        session = row.workout_session
        sets = [{
            'number': entry.set_number, 'weight_kg': entry.weight, 'reps': entry.reps, 'is_extra': entry.is_extra,
        } for entry in row.working_sets]
        series.append({
            'id': session.id,
            'completed_at': session.completed_at,
            'date': timezone.localdate(session.completed_at),
            'program_id': session.program_key or session.program_id,
            'program_name': session.program_name,
            'day_id': session.day_key or session.program_day_id,
            'day_name': session.name,
            'load_type': row.load_type,
            **performance(row.load_type, sets),
        })
        last_row = row
    latest = series[-1] if series else None
    previous = series[-2] if len(series) > 1 else None
    recommendation = None
    records = []
    signals = compare_performance(latest, previous) if latest else []
    if latest:
        planned = ProgramExercise.objects.filter(
            program_day_id=last_row.workout_session.program_day_id,
            program_day__program__user=user,
            exercise_id=last_row.exercise_id,
        ).first() if last_row.exercise_id else None
        if latest['load_type']:
            recommendation = recommend_progress(
                latest,
                planned.target_sets if planned else last_row.planned_count,
                planned.target_reps_min if planned else last_row.target_reps_min,
                planned.target_reps_max if planned else last_row.target_reps_max,
            )
        record_query = PersonalRecord.objects.filter(
            user=user, workout_session_id__in=[item['id'] for item in series],
        ).exclude(record_type=PersonalRecord.RecordType.ESTIMATED_ONE_REP_MAX, repetitions__gt=12)
        if exercise.isdigit():
            record_query = record_query.filter(
                Q(exercise_id=int(exercise)) | Q(workout_set__workout_exercise__exercise_key=int(exercise))
                | Q(exercise_id=None, exercise_name=options[exercise]),
            )
        else:
            record_query = record_query.filter(exercise_id=None, exercise_name=options[exercise])
        if record_query.filter(workout_session_id=latest['id']).exists():
            signals = [signal for signal in signals if signal not in {'maintained', 'reduced'}] + ['personal_record']
        records = list(record_query.values(
            'id', 'record_type', 'record_value', 'weight', 'repetitions', 'achieved_at',
        )[:12])
    return {
        'filters': {'program': str(program_id) if program_id else 'all', 'day': day, 'exercise': exercise, 'range': period},
        'active_program_id': active_id,
        'programs': [{'id': key, 'name': label} for key, label in sorted(programs.items(), key=lambda item: item[1].casefold())],
        'days': list(day_options.values()),
        'exercises': [{'id': key, 'name': label} for key, label in options.items()],
        'series': series, 'latest': latest, 'previous': previous,
        'signals': signals, 'records': records, 'recommendation': recommendation,
    }
