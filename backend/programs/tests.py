from datetime import timedelta

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from exercises.models import Equipment, Exercise, MuscleGroup
from tracking.workout_calendar import scheduled_days
from workouts.models import WorkoutSession
from .models import ProgramShare, WorkoutProgram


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

    def test_repeat_keeps_distinct_scheduled_days_and_existing_exercise_ids(self):
        payload = self.program_payload()
        monday = payload['days'][0]
        thursday = {**monday, 'day_of_week': 'thursday', 'repeat_from_weekday': 'monday', 'order': 1}
        payload['days'].append(thursday)
        created = self.client.post(reverse('program-list'), payload, format='json')
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        url = reverse('program-detail', args=[created.data['id']])
        original = self.client.get(url).data['days']
        self.assertEqual([day['repeat_from_weekday'] for day in original], ['', 'monday'])

        for day, saved in zip(payload['days'], original):
            day['id'] = saved['id']
            day['exercises'] = [{**monday['exercises'][0], 'id': saved['exercises'][0]['id'], 'target_sets': 5}]
        updated = self.client.put(url, payload, format='json')
        self.assertEqual(updated.status_code, status.HTTP_200_OK, updated.data)
        for old, new in zip(original, updated.data['days']):
            self.assertEqual(new['id'], old['id'])
            self.assertEqual(new['exercises'][0]['id'], old['exercises'][0]['id'])
            self.assertEqual(new['exercises'][0]['target_sets'], 5)
        program = WorkoutProgram.objects.get(pk=created.data['id'])
        self.assertEqual([(day['weekday'], day['id']) for day in scheduled_days(program)],
                         [(day['day_of_week'], day['id']) for day in original])

    def test_repeat_requires_one_distinct_scheduled_source(self):
        payload = self.program_payload()
        monday = payload['days'][0]
        for source in ('tuesday', 'thursday', 'flexible'):
            with self.subTest(source=source):
                payload['days'] = [monday, {**monday, 'day_of_week': 'thursday', 'repeat_from_weekday': source, 'order': 1}]
                response = self.client.post(reverse('program-list'), payload, format='json')
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, response.data)
        self.assertFalse(WorkoutProgram.objects.filter(user=self.user).exists())

    def test_user_cannot_access_another_users_program(self):
        program = WorkoutProgram.objects.create(user=self.other_user, name='Private')
        response = self.client.get(reverse('program-detail', args=[program.id]))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_share_preview_and_import_copy_an_inactive_snapshot_without_private_data(self):
        custom = Exercise.objects.create(
            name='Cable rotation', primary_muscle=self.exercise.primary_muscle, equipment=self.exercise.equipment,
            is_custom=True, created_by=self.user, instructions='private instructions',
        )
        payload = self.program_payload()
        original_item = payload['days'][0]['exercises'][0]
        original_item.update(exercise_id=custom.pk, notes='private note')
        payload['days'].append({**payload['days'][0], 'day_of_week': 'thursday', 'repeat_from_weekday': 'monday', 'order': 1})
        source = self.client.post(reverse('program-list'), payload, format='json').data
        share_url = reverse('program-share', args=[source['id']])
        first_code = self.client.post(share_url).data['code']
        self.assertEqual(self.client.post(share_url).data['code'], first_code)
        WorkoutProgram.objects.filter(pk=source['id']).update(name='Edited afterwards')

        active = WorkoutProgram.objects.create(user=self.other_user, name='Push Pull', is_active=True)
        existing = Exercise.objects.create(
            name=custom.name, primary_muscle=custom.primary_muscle, equipment=custom.equipment,
            is_custom=True, created_by=self.other_user, load_type=Exercise.LoadType.ASSISTED,
        )
        self.client.force_authenticate(self.other_user)
        self.assertEqual(self.client.post(share_url).status_code, status.HTTP_404_NOT_FOUND)
        grouped_code = ' - '.join(first_code[index:index + 4].lower() for index in range(0, 16, 4))
        code = {'code': grouped_code}
        preview = self.client.post(reverse('program-preview-shared'), code, format='json')
        self.assertEqual(preview.data, {
            'name': 'Push Pull',
            'days': [
                {'name': 'Pull', 'day_of_week': day, 'is_rest_day': False,
                 'exercises': [{'name': 'Cable rotation', 'sets': 3, 'reps_min': 8, 'reps_max': 12, 'rest_seconds': 90}]}
                for day in ('monday', 'thursday')
            ],
        })
        result = self.client.post(reverse('program-import-shared'), code, format='json')
        self.assertEqual(result.status_code, status.HTTP_201_CREATED, result.data)
        self.assertEqual(result.data['name'], 'Push Pull (2)')
        self.assertEqual(result.data['description'], '')
        self.assertFalse(result.data['is_active'])
        self.assertEqual([day['repeat_from_weekday'] for day in result.data['days']], ['', 'monday'])
        active.refresh_from_db()
        self.assertTrue(active.is_active)
        self.assertNotEqual(result.data['days'][0]['id'], source['days'][0]['id'])
        first, second = [day['exercises'][0] for day in result.data['days']]
        self.assertEqual(first['exercise']['id'], second['exercise']['id'])
        copied = Exercise.objects.get(pk=first['exercise']['id'])
        self.assertEqual(copied.created_by, self.other_user)
        self.assertNotIn(copied.pk, (custom.pk, existing.pk))
        self.assertEqual(copied.instructions, '')
        self.assertEqual(first['target_weight'], '0.00')
        self.assertEqual(first['notes'], '')
        self.assertEqual(self.client.get(reverse('program-detail', args=[source['id']])).status_code, status.HTTP_404_NOT_FOUND)

    def test_share_requires_sign_in_and_rejects_revoked_expired_or_malformed_codes(self):
        source = self.client.post(reverse('program-list'), self.program_payload(), format='json').data
        share_url = reverse('program-share', args=[source['id']])
        preview_url = reverse('program-preview-shared')
        code = self.client.post(share_url).data['code']
        self.client.force_authenticate(None)
        self.assertEqual(self.client.post(preview_url, {'code': code}).status_code, status.HTTP_401_UNAUTHORIZED)
        self.client.force_authenticate(self.other_user)
        self.assertEqual(self.client.delete(share_url).status_code, status.HTTP_404_NOT_FOUND)
        for malformed in ([], {'code': 'BAD'}, {'code': 8765}):
            self.assertEqual(self.client.post(preview_url, malformed, format='json').status_code, status.HTTP_400_BAD_REQUEST)
        ProgramShare.objects.filter(code=code).update(expires_at=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.client.post(preview_url, {'code': code}).status_code, status.HTTP_404_NOT_FOUND)
        self.client.force_authenticate(self.user)
        renewed = self.client.post(share_url).data['code']
        self.assertNotEqual(code, renewed)
        self.assertEqual(self.client.delete(share_url).status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(self.client.post(preview_url, {'code': renewed}).status_code, status.HTTP_404_NOT_FOUND)

    def test_missing_exercise_in_a_snapshot_rolls_back_custom_library_copies(self):
        custom = Exercise.objects.create(
            name='Cable rotation', primary_muscle=self.exercise.primary_muscle, equipment=self.exercise.equipment,
            is_custom=True, created_by=self.user,
        )
        payload = self.program_payload()
        items = payload['days'][0]['exercises']
        items.insert(0, {**items[0], 'exercise_id': custom.pk})
        items[1]['order'] = 1
        source = self.client.post(reverse('program-list'), payload, format='json').data
        code = self.client.post(reverse('program-share', args=[source['id']])).data['code']
        self.client.delete(reverse('program-exercise-detail', args=[source['days'][0]['exercises'][1]['id']]))
        self.exercise.delete()
        self.client.force_authenticate(self.other_user)
        response = self.client.post(reverse('program-import-shared'), {'code': code})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(Exercise.objects.filter(created_by=self.other_user).exists())
        self.assertFalse(WorkoutProgram.objects.filter(user=self.other_user).exists())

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
