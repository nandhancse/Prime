from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from exercises.models import Equipment, Exercise, MuscleGroup
from workouts.models import WorkoutSession
from .models import WorkoutProgram


User = get_user_model()


class ProgramApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user('program-owner', password='StrongPassword123')
        self.other_user = User.objects.create_user('other-owner', password='StrongPassword123')
        muscle, _ = MuscleGroup.objects.get_or_create(name='Back')
        equipment, _ = Equipment.objects.get_or_create(name='Cable')
        self.exercise, _ = Exercise.objects.get_or_create(
            name='Lat Pulldown', is_custom=False, defaults={'primary_muscle': muscle, 'equipment': equipment},
        )
        self.client.force_authenticate(self.user)

    def program_payload(self, name='Push Pull'):
        return {
            'name': name,
            'description': 'A simple starter program.',
            'days': [
                {
                    'name': 'Pull',
                    'day_of_week': 'monday',
                    'order': 0,
                    'is_rest_day': False,
                    'exercises': [
                        {
                            'exercise_id': self.exercise.id,
                            'order': 0,
                            'target_sets': 3,
                            'target_reps_min': 8,
                            'target_reps_max': 12,
                            'target_weight': '40.00',
                            'rest_seconds': 90,
                        }
                    ],
                }
            ],
        }

    def test_user_can_create_program_with_nested_days(self):
        response = self.client.post(
            reverse('program-list'),
            self.program_payload(),
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['days'][0]['exercises'][0]['target_sets'], 3)
        self.assertEqual(WorkoutProgram.objects.get().user, self.user)

    def test_user_cannot_access_another_users_program(self):
        program = WorkoutProgram.objects.create(user=self.other_user, name='Private')
        response = self.client.get(reverse('program-detail', args=[program.id]))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_activating_program_deactivates_previous_program(self):
        first = WorkoutProgram.objects.create(user=self.user, name='First', is_active=True)
        second = WorkoutProgram.objects.create(user=self.user, name='Second')

        response = self.client.post(reverse('program-activate', args=[second.id]))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        first.refresh_from_db()
        second.refresh_from_db()
        self.assertFalse(first.is_active)
        self.assertTrue(second.is_active)

    def test_rest_days_cannot_contain_exercises(self):
        payload = self.program_payload('Rest validation')
        payload['days'][0]['is_rest_day'] = True

        response = self.client.post(reverse('program-list'), payload, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('days', response.data)

    def test_invalid_rep_range_is_rejected(self):
        payload = self.program_payload('Invalid reps')
        payload['days'][0]['exercises'][0]['target_reps_min'] = 12
        payload['days'][0]['exercises'][0]['target_reps_max'] = 8

        response = self.client.post(reverse('program-list'), payload, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('days', response.data)

    def test_nested_edit_keeps_day_and_exercise_ids_when_reordered(self):
        payload = self.program_payload()
        second_day = {**payload['days'][0], 'name': 'Upper', 'order': 1}
        payload['days'].append(second_day)
        created = self.client.post(reverse('program-list'), payload, format='json').data
        first, second = created['days']
        session = WorkoutSession.objects.create(
            user=self.user, program_id=created['id'], program_day_id=first['id'], name='Pull',
        )
        for data, saved in zip(payload['days'], created['days'], strict=True):
            data['id'] = saved['id']
            data['exercises'] = [{**data['exercises'][0], 'id': saved['exercises'][0]['id']}]
            data['order'] = 1 - data['order']
        payload['days'][0]['name'] = 'Back day'
        response = self.client.put(reverse('program-detail', args=[created['id']]), payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([day['id'] for day in response.data['days']], [second['id'], first['id']])
        self.assertEqual(response.data['days'][1]['exercises'][0]['id'], first['exercises'][0]['id'])
        session.refresh_from_db()
        self.assertEqual(session.program_day_id, first['id'])

    def test_nested_duplicate_and_foreign_custom_exercise_are_rejected(self):
        payload = self.program_payload()
        exercises = payload['days'][0]['exercises']
        exercises.append({**exercises[0], 'order': 1})
        response = self.client.post(reverse('program-list'), payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        private = Exercise.objects.create(
            name='Private row', primary_muscle=self.exercise.primary_muscle,
            equipment=self.exercise.equipment, is_custom=True, created_by=self.other_user,
        )
        exercises[1]['exercise_id'] = private.id
        response = self.client.post(reverse('program-list'), payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(WorkoutProgram.objects.exists())

    def test_bad_nested_ids_leave_the_existing_program_unchanged(self):
        payload = self.program_payload()
        created = self.client.post(reverse('program-list'), payload, format='json').data
        url = reverse('program-detail', args=[created['id']])
        payload['name'] = 'Should roll back'
        payload['days'][0]['id'] = created['days'][0]['id']
        payload['days'][0]['exercises'][0]['id'] = 999999
        response = self.client.put(url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.client.get(url).data, created)

    def test_direct_day_and_exercise_creates_validate_order_and_duplicates(self):
        created = self.client.post(reverse('program-list'), self.program_payload(), format='json').data
        program_url = reverse('program-days', args=[created['id']])
        self.assertEqual(self.client.post(program_url, {'name': 'Rest', 'order': 0}).status_code, 400)
        self.assertEqual(self.client.post(program_url, {'name': 'Rest'}).data['order'], 1)
        day_id = created['days'][0]['id']
        exercise_url = reverse('program-day-exercise-create', args=[day_id])
        self.assertEqual(self.client.post(exercise_url, {'exercise_id': self.exercise.id}).status_code, 400)
        detail_url = reverse('program-day-detail', args=[day_id])
        self.assertEqual(self.client.patch(detail_url, {'is_rest_day': True}, format='json').status_code, 400)
