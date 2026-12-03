from datetime import timedelta, timezone as utc_timezone

from django.db.models import Sum
from django.utils import timezone

from .models import XPTransaction
from .services import level_for_xp


PERIODS = ('weekly', 'monthly', 'all')


def leaderboard(user, period):
    now = timezone.now().astimezone(utc_timezone.utc)
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    starts = {'weekly': today - timedelta(days=today.weekday()), 'monthly': today.replace(day=1)}
    start = starts.get(period)
    eligible = XPTransaction.objects.filter(
        user__is_active=True,
        user__fitness_profile__leaderboard_opt_in=True,
    ).exclude(reason=XPTransaction.Reason.BODY_MEASUREMENT)
    current = eligible.filter(created_at__gte=start) if start else eligible
    scores = current.values(
        'user_id', 'user__fitness_profile__leaderboard_name', 'user__fitness_profile__display_name',
    ).annotate(score=Sum('amount')).order_by('-score', 'user_id')
    top = list(scores[:50])
    my_score = next((row for row in top if row['user_id'] == user.pk), None)
    if my_score is None:
        my_score = scores.filter(user_id=user.pk).first()
    ids = [row['user_id'] for row in top]
    if my_score is not None:
        ids.append(user.pk)
    levels = {
        row['user_id']: level_for_xp(row['total'])
        for row in eligible.filter(user_id__in=ids).order_by().values('user_id').annotate(total=Sum('amount'))
    }

    def entry(row, rank):
        name = row['user__fitness_profile__leaderboard_name'] or row['user__fitness_profile__display_name']
        name = name.strip()
        return {
            'rank': rank,
            'display_name': name if name and '@' not in name else 'PRime athlete',
            'xp': row['score'],
            'level': levels[row['user_id']],
            'is_you': row['user_id'] == user.pk,
        }

    ranking = []
    rank, previous = 0, None
    for position, row in enumerate(top, 1):
        if row['score'] != previous:
            rank, previous = position, row['score']
        ranking.append(entry(row, rank))
    own_entry = next((row for row in ranking if row['is_you']), None)
    if own_entry is None and my_score is not None:
        own_entry = entry(my_score, scores.filter(score__gt=my_score['score']).count() + 1)

    return {'period': period, 'starts_at': start, 'rankings': ranking, 'my_position': own_entry}
