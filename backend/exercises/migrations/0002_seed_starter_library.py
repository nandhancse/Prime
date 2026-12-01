from django.db import migrations

from exercises.starter_library_v1 import seed_starter_library


def seed(apps, schema_editor):
    seed_starter_library(apps, schema_editor.connection.alias)


class Migration(migrations.Migration):
    dependencies = [('exercises', '0001_initial')]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
