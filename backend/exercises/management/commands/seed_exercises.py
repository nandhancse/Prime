from django.apps import apps
from django.core.management.base import BaseCommand
from django.db import DEFAULT_DB_ALIAS, transaction

from exercises.starter_library_v1 import EXERCISES, seed_starter_library


class Command(BaseCommand):
    help = 'Safely create the starter PRime muscle groups, equipment, and exercises.'

    @transaction.atomic
    def handle(self, *args, **options):
        created = seed_starter_library(apps, DEFAULT_DB_ALIAS, include_load_type=True)
        self.stdout.write(self.style.SUCCESS(
            f'Seed complete: {created} exercises created, {len(EXERCISES) - created} already present.'
        ))
