from django.apps import apps
from django.core.management.base import BaseCommand
from django.db import DEFAULT_DB_ALIAS, transaction

from exercises.starter_library_v1 import EXERCISES, seed_starter_library
from exercises.training_library_v2 import EXERCISES as TRAINING_EXERCISES, seed_training_library


class Command(BaseCommand):
    help = 'Safely create the starter PRime muscle groups, equipment, and exercises.'

    @transaction.atomic
    def handle(self, *args, **options):
        created = seed_starter_library(apps, DEFAULT_DB_ALIAS, include_load_type=True)
        created += seed_training_library(apps, DEFAULT_DB_ALIAS)
        self.stdout.write(self.style.SUCCESS(
            f'Seed complete: {created} exercises created, {len(EXERCISES) + len(TRAINING_EXERCISES) - created} already present.'
        ))
