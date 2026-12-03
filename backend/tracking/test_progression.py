from datetime import date, datetime, timedelta, timezone as utc_timezone
from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import UserProfile
from exercises.models import Equipment, Exercise
from programs.models import ProgramDay, ProgramExercise, WorkoutProgram
from workouts.models import WorkoutExercise, WorkoutSession, WorkoutSet

from .models import BodyMeasurement, PersonalRecord, XPTransaction
from .progression import compare_performance, estimated_strength, performance, range_start, recommend_progress


User = get_user_model()


def logged(*pairs):
    return [
        {'number': index, 'weight_kg': Decimal(weight), 'reps': reps, 'is_extra': False}
        for index, (weight, reps) in enumerate(pairs, 1)
    ]


class ProgressionTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user('training')
        self.other = User.objects.create_user('private')
        self.client.force_authenticate(self.user)
        self.exercise = Exercise.objects.get(name='Barbell Bench Press')
        self.program = WorkoutProgram.objects.create(user=self.user, name='Upper body', is_active=True)
        self.day = ProgramDay.objects.create(program=self.program, name='Push')
        self.plan = ProgramExercise.objects.create(
            program_day=self.day, exercise=self.exercise, target_sets=2, target_weight=120,
        )
        self.uri = reverse('training-progress')

    def workout(self, *sets, user=None, day=None, exercise=None, age=0, status='completed'):
        day = day or self.day
        exercise = exercise or self.exercise
        session = WorkoutSession.objects.create(
            user=user or self.user, program=day.program, program_day=day,
            name=day.name, program_name=day.program.name, status=status,
            completed_at=timezone.now()-timedelta(days=age) if status == 'completed' else None,
        )
        movement = WorkoutExercise.objects.create(
            workout_session=session, exercise=exercise, exercise_name=exercise.name,
            planned_weight=123, target_reps_min=8, target_reps_max=12,
        )
        for number, (weight, reps) in enumerate(sets, 1):
            WorkoutSet.objects.create(
                workout_exercise=movement, set_number=number, weight=weight,
                reps=reps or 0, is_completed=reps is not None,
            )
        return session

    def test_weighted_progress_uses_only_completed_sets_and_compares_like_for_like(self):
        self.workout((40, 10), (40, 8), (200, None), age=8)
        latest = self.workout((40, 12), (40, 10), (500, None), age=2)
        self.workout((80, 9), status='cancelled')
        self.workout((95, 15), user=self.other)
        report = self.client.get(self.uri).data
        self.assertEqual(report['filters']['program'], str(self.program.pk))
        self.assertEqual(report['latest']['id'], latest.pk)
        self.assertEqual(report['latest']['working_weight_kg'], 40)
        self.assertEqual(report['latest']['volume_kg'], 880)
        self.assertEqual(report['latest']['set_count'], 2)
        self.assertEqual(report['previous']['total_reps'], 18)
        self.assertEqual(report['signals'], ['volume_increased', 'estimated_strength_increased', 'reps_increased'])
        self.assertEqual(report['recommendation']['kind'], 'build_reps')

    def test_double_progression_waits_for_all_planned_sets(self):
        for values, expected in (
            ([(40, 12)], 'finish_working_sets'),
            ([(40, 12), (40, 10)], 'build_reps'),
            ([(40, 12), (40, 12)], 'consider_more_weight'),
            ([(40, 12), (35, 12)], 'compare_matching_sets'),
        ):
            with self.subTest(values=values):
                actual = {'load_type': 'weighted', 'sets': logged(*values)}
                self.assertEqual(recommend_progress(actual, 2, 8, 12)['kind'], expected)

    def test_more_sets_and_volume_do_not_imply_more_strength(self):
        previous = {'load_type': 'weighted', **performance('weighted', logged((40, 8), (40, 8)))}
        latest = {'load_type': 'weighted', **performance('weighted', logged((40, 8), (40, 8), (40, 8)))}
        self.assertEqual(compare_performance(latest, previous), ['sets_increased', 'volume_increased'])
        self.assertEqual(compare_performance(previous, previous), ['maintained'])
        self.assertEqual(compare_performance(previous, latest), ['reduced'])
        self.assertEqual(estimated_strength(Decimal('100'), 1), 100)
        self.assertIsNone(estimated_strength(Decimal('100'), 20))

    def test_bodyweight_and_assistance_have_real_reps_without_fake_lifting_volume(self):
        body = Exercise.objects.get(name='Push-Up')
        assisted = Exercise.objects.create(
            name='Assisted pull-up', equipment=Equipment.objects.get(name='Machine'),
            primary_muscle=body.primary_muscle, load_type='assisted', created_by=self.user, is_custom=True,
        )
        self.workout((0, 9), (0, 10), exercise=body, age=3)
        body_report = self.client.get(self.uri, {'exercise': body.pk}).data
        self.assertEqual(body_report['latest']['total_reps'], 19)
        self.assertIsNone(body_report['latest']['volume_kg'])
        self.assertIsNone(body_report['latest']['estimated_1rm_kg'])
        self.workout((25, 10), (25, 10), exercise=assisted, age=2)
        self.workout((20, 10), (20, 10), exercise=assisted, age=1)
        report = self.client.get(self.uri, {'exercise': assisted.pk}).data
        self.assertEqual(report['signals'], ['assistance_reduced'])
        self.assertEqual(report['latest']['working_weight_kg'], 20)
        self.assertIsNone(report['latest']['volume_kg'])
        active = self.workout((15, 10), exercise=assisted, status='in_progress')
        self.assertEqual(self.client.post(reverse('workout-complete', args=[active.pk])).status_code, 200)
        self.assertEqual(
            set(PersonalRecord.objects.filter(workout_session=active).values_list('record_type', flat=True)),
            {'assisted_reps', 'least_assistance'},
        )

    def test_filtering_program_day_and_dates_and_preserving_deleted_plan(self):
        historical = self.workout((35, 9), age=120)
        recent = self.workout((45, 8), age=1)
        other_program = WorkoutProgram.objects.create(user=self.user, name='Other plan')
        other_day = ProgramDay.objects.create(program=other_program, name='Alternative')
        otherwise = self.workout((50, 8), day=other_day)
        foreign = WorkoutProgram.objects.create(user=self.other, name='Private plan')
        self.assertEqual(self.client.get(self.uri, {'program': foreign.pk}).status_code, 400)
        self.assertEqual(self.client.get(self.uri, {'day': other_day.pk}).status_code, 400)
        data = self.client.get(self.uri, {'program': 'all', 'range': 'all', 'day': self.day.pk}).data
        self.assertEqual([row['id'] for row in data['series']], [historical.pk, recent.pk])
        self.assertNotIn(otherwise.pk, [row['id'] for row in data['series']])
        self.assertEqual(len(self.client.get(self.uri, {'range': '3m'}).data['series']), 1)
        self.assertEqual(range_start('3m', date(2026, 5, 31)), date(2026, 2, 28))
        self.plan.target_weight = 70
        self.plan.save()
        program_id = self.program.pk
        self.program.delete()
        data = self.client.get(self.uri, {'program': program_id, 'range': 'all'}).data
        self.assertEqual(data['latest']['day_name'], 'Push')
        self.assertEqual(data['latest']['working_weight_kg'], 45)
        self.assertEqual(data['latest']['program_name'], 'Upper body')

    def test_incomplete_workout_never_supplies_progress_or_reward(self):
        active = self.workout((100, None), status='in_progress')
        self.assertEqual(self.client.post(reverse('workout-complete', args=[active.pk])).status_code, 200)
        self.assertEqual(self.client.get(self.uri).data['series'], [])
        self.assertFalse(XPTransaction.objects.filter(user=self.user).exists())

    def test_body_progress_measures_change_from_stable_start_and_target(self):
        UserProfile.objects.filter(user=self.user).update(
            starting_weight_kg=80, current_weight_kg=78, target_weight_kg=72, primary_fitness_goal='fat_loss',
        )
        BodyMeasurement.objects.create(user=self.user, date=timezone.localdate(), body_weight_kg=76)
        BodyMeasurement.objects.create(user=self.other, date=timezone.localdate(), body_weight_kg=95)
        report = self.client.get(reverse('body-progress')).data
        self.assertEqual(report['starting_kg'], 80)
        self.assertEqual(report['latest_kg'], 76)
        self.assertEqual(report['change_kg'], -4)
        self.assertEqual(report['target_percentage'], 50)

    def test_reward_cap_keeps_legitimate_logged_sessions_and_blocks_farming(self):
        for _ in range(4):
            session = self.workout((35, 10), status='in_progress')
            response = self.client.post(reverse('workout-complete', args=[session.pk]))
            self.assertEqual(response.status_code, 200)
        self.assertEqual(WorkoutSession.objects.filter(user=self.user, status='completed').count(), 4)
        self.assertEqual(XPTransaction.objects.filter(user=self.user, reason='workout_complete').count(), 3)
        self.assertEqual(response.data['completion_summary']['xp_awarded'], 0)


class LeaderboardTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user('viewer', email='viewer@example.com')
        self.client.force_authenticate(self.user)
        self.uri = reverse('leaderboard')
        self.today = datetime(2026, 12, 17, 12, tzinfo=utc_timezone.utc)

    def add_xp(self, user, points, reference, *, age=0, reason='workout_complete'):
        award = XPTransaction.objects.create(user=user, amount=points, reference=reference, reason=reason)
        XPTransaction.objects.filter(pk=award.pk).update(created_at=self.today - timedelta(days=age))

    def test_periods_ties_and_opt_out_never_expose_private_profile_fields(self):
        peer = User.objects.create_user('peer', email='peer@example.com')
        private = User.objects.create_user('private-member', email='private@example.com')
        UserProfile.objects.filter(user=self.user).update(leaderboard_opt_in=True, leaderboard_name='Viewer')
        UserProfile.objects.filter(user=peer).update(leaderboard_opt_in=True, display_name='peer@example.com', height_cm=191)
        self.add_xp(self.user, 50, 'viewer-week')
        self.add_xp(peer, 50, 'peer-week')
        self.add_xp(peer, 400, 'old-month', age=10)
        self.add_xp(self.user, 200, 'prior-month', age=30)
        self.add_xp(private, 10000, 'private')
        self.add_xp(self.user, 5, 'measurement', reason='body_measurement')
        with patch('django.utils.timezone.now', return_value=self.today):
            weekly = self.client.get(self.uri, {'period': 'weekly'}).data
            monthly = self.client.get(self.uri, {'period': 'monthly'}).data
            all_time = self.client.get(self.uri, {'period': 'all'}).data
            self.assertEqual([row['rank'] for row in weekly['rankings']], [1, 1])
            self.assertEqual(weekly['my_position']['xp'], 50)
            self.assertEqual(monthly['rankings'][0]['xp'], 450)
            self.assertEqual(all_time['my_position']['xp'], 250)
            self.assertEqual(set(all_time['rankings'][0]), {'rank', 'display_name', 'xp', 'level', 'is_you'})
            self.assertNotIn('@example.com', str(all_time))
            self.assertEqual(all_time['rankings'][0]['display_name'], 'PRime athlete')
            self.assertEqual(self.client.patch(reverse('profile'), {'leaderboard_opt_in': False}, format='json').status_code, 200)
            result = self.client.get(self.uri).data
            self.assertIsNone(result['my_position'])
            self.assertEqual(len(result['rankings']), 1)
        self.assertEqual(self.client.post(self.uri, {'xp': 9000}).status_code, 405)

    def test_personal_rank_is_included_outside_the_first_fifty(self):
        UserProfile.objects.filter(user=self.user).update(leaderboard_opt_in=True)
        self.add_xp(self.user, 10, 'watcher')
        peers = User.objects.bulk_create([User(username=f'athlete-{i}') for i in range(50)])
        UserProfile.objects.bulk_create([UserProfile(user=peer, leaderboard_opt_in=True) for peer in peers])
        XPTransaction.objects.bulk_create([
            XPTransaction(user=peer, amount=50, reference='first', reason='workout_complete') for peer in peers
        ])
        data = self.client.get(self.uri, {'period': 'all'}).data
        self.assertEqual(len(data['rankings']), 50)
        self.assertEqual({row['rank'] for row in data['rankings']}, {1})
        self.assertEqual(data['my_position']['rank'], 51)
