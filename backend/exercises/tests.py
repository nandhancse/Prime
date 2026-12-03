from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Equipment, Exercise, MuscleGroup
from .starter_library_v1 import EQUIPMENT, EXERCISES, MUSCLE_GROUPS
from .training_library_v2 import EXERCISES as TRAINING_EXERCISES


User = get_user_model()


class ExerciseApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user('owner', password='StrongPassword123')
        self.other_user = User.objects.create_user('other', password='StrongPassword123')
        self.muscle = MuscleGroup.objects.get(name='Chest')
        self.equipment = Equipment.objects.get(name='Barbell')
        self.system_exercise = Exercise.objects.get(name='Barbell Bench Press', is_custom=False)
        self.other_custom_exercise = Exercise.objects.create(
            name='Other User Press',
            primary_muscle=self.muscle,
            equipment=self.equipment,
            is_custom=True,
            created_by=self.other_user,
        )
        self.client.force_authenticate(self.user)

    def test_authenticated_user_can_list_system_exercises(self):
        response = self.client.get(reverse('exercise-list'))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertContains(response, 'Barbell Bench Press')
        self.assertNotContains(response, 'Other User Press')

    def test_user_can_create_custom_exercise(self):
        response = self.client.post(
            reverse('exercise-list'),
            {
                'name': 'Paused Bench Press',
                'primary_muscle_id': self.muscle.id,
                'secondary_muscle_ids': [],
                'equipment_id': self.equipment.id,
                'instructions': 'Pause briefly on the chest.',
            },
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        exercise = Exercise.objects.get(name='Paused Bench Press')
        self.assertTrue(exercise.is_custom)
        self.assertEqual(exercise.created_by, self.user)

    def test_user_cannot_edit_another_users_custom_exercise(self):
        response = self.client.patch(
            reverse('exercise-detail', args=[self.other_custom_exercise.id]),
            {'name': 'Changed'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_user_can_edit_own_custom_exercise(self):
        exercise = Exercise.objects.create(
            name='Owner Press',
            primary_muscle=self.muscle,
            equipment=self.equipment,
            is_custom=True,
            created_by=self.user,
        )

        response = self.client.patch(
            reverse('exercise-detail', args=[exercise.id]),
            {'name': 'Owner Tempo Press'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        exercise.refresh_from_db()
        self.assertEqual(exercise.name, 'Owner Tempo Press')

    def test_user_cannot_delete_system_exercise(self):
        response = self.client.delete(
            reverse('exercise-detail', args=[self.system_exercise.id])
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Exercise.objects.filter(pk=self.system_exercise.id).exists())

    def test_seed_fills_empty_library_and_keeps_existing_rows(self):
        Exercise.objects.all().delete()
        Equipment.objects.all().delete()
        MuscleGroup.objects.all().delete()
        call_command('seed_exercises', stdout=StringIO())
        exercise = Exercise.objects.get(name='Barbell Bench Press', is_custom=False)
        exercise.secondary_muscles.add(MuscleGroup.objects.get(name='Triceps'))
        call_command('seed_exercises', stdout=StringIO())
        self.assertEqual(MuscleGroup.objects.count(), len(MUSCLE_GROUPS))
        self.assertEqual(Equipment.objects.count(), len(EQUIPMENT))
        self.assertEqual(Exercise.objects.count(), len(EXERCISES) + len(TRAINING_EXERCISES))
        self.assertEqual(Exercise.objects.get(name=exercise.name).id, exercise.id)
        self.assertEqual(list(exercise.secondary_muscles.values_list('name', flat=True)), ['Triceps'])

    def test_new_library_aliases_preserve_bodyweight_and_assistance(self):
        response = self.client.get(reverse('exercise-list'), {'search': 'hyperextension'})
        self.assertEqual([(item['name'], item['load_type']) for item in response.data],
                         [('45 Degree Back Extension', 'bodyweight')])
        response = self.client.get(reverse('exercise-list'), {'search': 'baysian curl'})
        self.assertEqual([item['name'] for item in response.data], ['Bayesian Cable Curl'])
        self.assertEqual(Exercise.objects.get(name='Assisted Pull-Up').load_type, 'assisted')

    def test_foreign_custom_exercise_is_hidden_from_detail_and_delete(self):
        url = reverse('exercise-detail', args=[self.other_custom_exercise.id])
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.delete(url).status_code, 404)
        self.client.force_authenticate(self.other_user)
        self.assertEqual(self.client.delete(url).status_code, 204)

    def test_changing_primary_muscle_removes_it_from_existing_secondary_muscles(self):
        exercise = Exercise.objects.create(
            name='My press', primary_muscle=self.muscle, equipment=self.equipment,
            is_custom=True, created_by=self.user,
        )
        shoulders = MuscleGroup.objects.get(name='Shoulders')
        triceps = MuscleGroup.objects.get(name='Triceps')
        exercise.secondary_muscles.add(shoulders, triceps)
        url = reverse('exercise-detail', args=[exercise.id])
        result = self.client.patch(url, {'primary_muscle_id': shoulders.id}, format='json')
        self.assertEqual(result.status_code, 200)
        self.assertEqual([item['id'] for item in result.data['secondary_muscles']], [triceps.id])
