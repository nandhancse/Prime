from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from django.contrib.auth import get_user_model
from django.db import close_old_connections, connections
from django.test import TransactionTestCase, skipUnlessDBFeature
from django.urls import reverse
from rest_framework.test import APIClient

from exercises.models import Equipment, Exercise, MuscleGroup
from programs.models import ProgramDay, ProgramExercise, WorkoutProgram
from tracking.models import XPTransaction
from workouts.models import WorkoutSession, WorkoutSet


@skipUnlessDBFeature('has_select_for_no_key_update')
class ConcurrentWorkoutTests(TransactionTestCase):
    def test_overlapping_start_and_completion_requests_are_idempotent(self):
        user = get_user_model().objects.create_user('concurrent-athlete')
        program = WorkoutProgram.objects.create(user=user, name='Concurrency')
        day = ProgramDay.objects.create(program=program, name='Push')
        muscle = MuscleGroup.objects.create(name='Test muscle')
        equipment = Equipment.objects.create(name='Test equipment')
        exercise = Exercise.objects.create(name='Concurrent press', primary_muscle=muscle, equipment=equipment)
        ProgramExercise.objects.create(program_day=day, exercise=exercise)

        def post_twice(url, payload):
            barrier = Barrier(2, timeout=10)

            def post():
                close_old_connections()
                try:
                    client = APIClient()
                    client.force_authenticate(user)
                    barrier.wait()
                    response = client.post(url, payload, format='json')
                    return response.status_code, response.data
                finally:
                    connections.close_all()

            with ThreadPoolExecutor(max_workers=2) as workers:
                return list(workers.map(lambda _: post(), range(2)))

        started = post_twice(reverse('workout-start'), {'program_day_id': day.id})
        self.assertEqual(sorted(code for code, _ in started), [200, 201])
        session = WorkoutSession.objects.get(user=user)
        self.assertEqual({body['id'] for _, body in started}, {session.id})
        self.assertEqual(WorkoutSet.objects.filter(workout_exercise__workout_session=session).count(), 3)
        client = APIClient()
        client.force_authenticate(user)
        set_id = started[0][1]['exercises'][0]['sets'][0]['id']
        saved = client.patch(reverse('workout-set-detail', args=[set_id]), {
            'weight': '60.00', 'reps': 8, 'is_completed': True,
        }, format='json')
        self.assertEqual(saved.status_code, 200)

        completed = post_twice(reverse('workout-complete', args=[session.id]), {})
        self.assertEqual([code for code, _ in completed], [200, 200])
        self.assertEqual(completed[0][1]['completion_summary'], completed[1][1]['completion_summary'])
        self.assertCountEqual(session.xp_transactions.values_list('reason', flat=True), [
            XPTransaction.Reason.WORKOUT_COMPLETE, XPTransaction.Reason.PERSONAL_RECORD,
        ])
