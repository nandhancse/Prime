from datetime import datetime, timezone
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from exercises.models import Exercise
from workouts.models import WorkoutSession


class WorkoutCalendarTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='workout-calendar')
        self.client.force_authenticate(self.user)
        self.exercise = Exercise.objects.get(name='Lat Pulldown')

    def create_schedule(self):
        response = self.client.post(reverse('program-list'), {
            'name': 'Weekly plan', 'is_active': True,
            'days': [
                {'name': 'Back', 'day_of_week': 'monday', 'order': 0,
                 'exercises': [{'exercise_id': self.exercise.id, 'slot_key': 'lats'}]},
                {'name': 'Rest', 'day_of_week': 'tuesday', 'order': 1, 'is_rest_day': True},
                {'name': 'Pull', 'day_of_week': 'wednesday', 'order': 2,
                 'exercises': [{'exercise_id': self.exercise.id}]},
            ],
        }, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['days'][0]['exercises'][0]['slot_key'], 'lats')
        return response.data

    def calendar(self):
        response = self.client.get(reverse('workout-calendar'), {'month': '2026-01'})
        self.assertEqual(response.status_code, 200)
        return {entry['date'].isoformat(): entry for entry in response.data['days']}

    @patch('django.utils.timezone.now', return_value=datetime(2026, 1, 5, 12, tzinfo=timezone.utc))
    def test_skip_undo_and_later_activity_are_private(self, now):
        self.create_schedule()
        skip = reverse('skip-today')
        self.assertEqual(self.client.post(skip).data['status'], 'skipped')
        self.assertEqual(self.client.post(skip).status_code, 200)
        self.assertEqual(self.calendar()['2026-01-05']['status'], 'skipped')
        self.assertEqual(self.client.delete(skip).status_code, 204)
        self.assertEqual(self.calendar()['2026-01-05']['status'], 'scheduled')
        self.client.post(skip)
        workout = WorkoutSession.objects.create(
            user=self.user, name='Extra training', status='completed', completed_at=now.return_value,
        )
        completed = self.calendar()['2026-01-05']
        self.assertEqual(completed['status'], 'completed')
        self.assertEqual(completed['workouts'], [{'id': workout.pk, 'name': 'Extra training'}])
        other = get_user_model().objects.create_user(username='another-athlete')
        self.client.force_authenticate(other)
        self.assertEqual(self.client.post(skip).status_code, 400)
        self.assertEqual(self.calendar()['2026-01-05']['status'], 'unplanned')

    @patch('django.utils.timezone.now', return_value=datetime(2026, 1, 5, 12, tzinfo=timezone.utc))
    def test_past_schedule_survives_program_changes(self, now):
        program = self.create_schedule()
        now.return_value = datetime(2026, 1, 7, 12, tzinfo=timezone.utc)
        self.assertEqual(self.client.delete(reverse('program-detail', args=[program['id']])).status_code, 204)
        days = self.calendar()
        self.assertEqual(days['2026-01-04']['status'], 'unplanned')
        self.assertEqual(days['2026-01-05']['status'], 'missed')
        self.assertEqual(days['2026-01-05']['name'], 'Back')
        self.assertEqual(days['2026-01-06']['status'], 'rest')
        self.assertEqual(days['2026-01-07']['status'], 'unplanned')
