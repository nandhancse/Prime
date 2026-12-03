from django.db import migrations

from exercises.training_library_v2 import seed_training_library


def seed(apps, schema_editor):
    seed_training_library(apps, schema_editor.connection.alias)


class Migration(migrations.Migration):
    dependencies = [('exercises', '0003_training_upgrade')]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
