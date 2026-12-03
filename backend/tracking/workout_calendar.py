from datetime import timedelta

from django.utils import timezone

from programs.models import WorkoutProgram
from workouts.models import WorkoutSession

from .models import SkippedWorkout, WorkoutSchedule


WEEKDAYS = ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday')


def scheduled_days(program):
    if not program:
        return []
    days = {}
    for day in program.days.all():
        if day.day_of_week not in WEEKDAYS or (not day.is_rest_day and not day.exercises.all()):
            continue
        entry = {'id': day.id, 'weekday': day.day_of_week, 'name': day.name, 'rest': day.is_rest_day}
        previous = days.get(day.day_of_week)
        if not previous or (previous['rest'] and not day.is_rest_day):
            days[day.day_of_week] = entry
    return list(days.values())


def active_schedule(user):
    program = WorkoutProgram.objects.filter(user=user, is_active=True).prefetch_related('days__exercises').first()
    return scheduled_days(program)


def record_schedule(user):
    days = active_schedule(user)
    today = timezone.localdate()
    schedule = WorkoutSchedule.objects.filter(user=user, effective_date__lte=today).order_by('-effective_date').first()
    if days != (schedule.days if schedule else []):
        WorkoutSchedule.objects.update_or_create(user=user, effective_date=today, defaults={'days': days})


def calendar_days(user, start, end, current_schedule):
    today = timezone.localdate()
    revisions = WorkoutSchedule.objects.filter(user=user, effective_date__lte=min(end, today))
    first = revisions.filter(effective_date__lt=start).order_by('-effective_date').first()
    current = {day['weekday']: day for day in (first.days if first else [])}
    upcoming = {day['weekday']: day for day in current_schedule}
    changes = {
        revision.effective_date: {day['weekday']: day for day in revision.days}
        for revision in revisions.filter(effective_date__gte=start)
    }
    workouts = {}
    for session in WorkoutSession.objects.filter(
        user=user, status=WorkoutSession.Status.COMPLETED, completed_at__date__range=(start, end),
    ).order_by('-completed_at', '-id').values('id', 'name', 'day_key', 'completed_at'):
        workouts.setdefault(timezone.localdate(session['completed_at']), []).append({
            'id': session['id'], 'name': session['name'], 'day_key': session['day_key'],
        })
    skipped = dict(SkippedWorkout.objects.filter(user=user, date__range=(start, end)).values_list('date', 'workout_name'))

    output = []
    for offset in range((end - start).days + 1):
        day = start + timedelta(days=offset)
        current = changes.get(day, current)
        plan = (upcoming if day >= today else current).get(WEEKDAYS[day.weekday()])
        finished = workouts.get(day, [])
        if plan and any(workout['day_key'] == plan['id'] for workout in finished):
            plan_status = 'completed'
        elif day in skipped:
            plan_status = 'skipped'
        elif plan and not plan['rest']:
            plan_status = 'missed' if day < today else 'scheduled'
        else:
            plan_status = 'rest' if plan else 'unplanned'
        output.append({
            'date': day, 'status': 'completed' if finished else plan_status, 'plan_status': plan_status, 'plan': plan,
            'workouts': [{'id': workout['id'], 'name': workout['name']} for workout in finished],
            'name': skipped.get(day) if plan_status == 'skipped' else (plan['name'] if plan else ''),
        })
    return output
