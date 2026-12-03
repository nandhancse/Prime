from django.utils.text import slugify


MUSCLE_GROUPS = [
    'Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Quadriceps',
    'Hamstrings', 'Glutes', 'Calves', 'Core', 'Forearms', 'Full Body',
]

EQUIPMENT = [
    'Barbell', 'Dumbbell', 'Machine', 'Cable', 'Bodyweight', 'Smith Machine',
    'Kettlebell', 'Resistance Band', 'Other',
]

EXERCISES = [
    ('Barbell Bench Press', 'Chest', 'Barbell'),
    ('Dumbbell Bench Press', 'Chest', 'Dumbbell'),
    ('Incline Dumbbell Press', 'Chest', 'Dumbbell'),
    ('Chest Press Machine', 'Chest', 'Machine'),
    ('Cable Fly', 'Chest', 'Cable'),
    ('Push-Up', 'Chest', 'Bodyweight'),
    ('Lat Pulldown', 'Back', 'Cable'),
    ('Pull-Up', 'Back', 'Bodyweight'),
    ('Barbell Row', 'Back', 'Barbell'),
    ('Seated Cable Row', 'Back', 'Cable'),
    ('One-Arm Dumbbell Row', 'Back', 'Dumbbell'),
    ('T-Bar Row', 'Back', 'Machine'),
    ('Overhead Press', 'Shoulders', 'Barbell'),
    ('Dumbbell Shoulder Press', 'Shoulders', 'Dumbbell'),
    ('Lateral Raise', 'Shoulders', 'Dumbbell'),
    ('Rear Delt Fly', 'Shoulders', 'Dumbbell'),
    ('Face Pull', 'Shoulders', 'Cable'),
    ('Barbell Curl', 'Biceps', 'Barbell'),
    ('Dumbbell Curl', 'Biceps', 'Dumbbell'),
    ('Hammer Curl', 'Biceps', 'Dumbbell'),
    ('Preacher Curl', 'Biceps', 'Machine'),
    ('Cable Curl', 'Biceps', 'Cable'),
    ('Triceps Pushdown', 'Triceps', 'Cable'),
    ('Skull Crusher', 'Triceps', 'Barbell'),
    ('Overhead Triceps Extension', 'Triceps', 'Dumbbell'),
    ('Close-Grip Bench Press', 'Triceps', 'Barbell'),
    ('Bench Dip', 'Triceps', 'Bodyweight'),
    ('Barbell Back Squat', 'Quadriceps', 'Barbell'),
    ('Leg Press', 'Quadriceps', 'Machine'),
    ('Leg Extension', 'Quadriceps', 'Machine'),
    ('Romanian Deadlift', 'Hamstrings', 'Barbell'),
    ('Leg Curl', 'Hamstrings', 'Machine'),
    ('Walking Lunge', 'Quadriceps', 'Dumbbell'),
    ('Bulgarian Split Squat', 'Quadriceps', 'Dumbbell'),
    ('Hip Thrust', 'Glutes', 'Barbell'),
    ('Standing Calf Raise', 'Calves', 'Machine'),
    ('Plank', 'Core', 'Bodyweight'),
    ('Crunch', 'Core', 'Bodyweight'),
    ('Hanging Leg Raise', 'Core', 'Bodyweight'),
    ('Cable Crunch', 'Core', 'Cable'),
    ('Russian Twist', 'Core', 'Bodyweight'),
]


def seed_starter_library(apps, database, *, include_load_type=False):
    muscle = apps.get_model('exercises', 'MuscleGroup').objects.using(database)
    equipment = apps.get_model('exercises', 'Equipment').objects.using(database)
    exercise = apps.get_model('exercises', 'Exercise').objects.using(database)

    def with_slug(model, fields, name, defaults=None):
        existing = model.filter(**fields).first()
        if existing:
            return existing, False
        base = slugify(name)
        slug = base
        suffix = 2
        while model.filter(slug=slug).exists():
            slug = f'{base}-{suffix}'
            suffix += 1
        return model.get_or_create(**fields, defaults={'slug': slug, **(defaults or {})})

    muscles = {name: with_slug(muscle, {'name': name}, name)[0] for name in MUSCLE_GROUPS}
    equipment_by_name = {name: with_slug(equipment, {'name': name}, name)[0] for name in EQUIPMENT}
    created = 0
    for name, muscle_name, equipment_name in EXERCISES:
        _, added = with_slug(exercise, {'name': name, 'is_custom': False}, name, {
            'primary_muscle': muscles[muscle_name],
            'equipment': equipment_by_name[equipment_name],
            'instructions': f'Perform {name} with controlled form and a comfortable range of motion.',
            **({'load_type': 'bodyweight'} if include_load_type and equipment_name == 'Bodyweight' else {}),
        })
        created += added
    return created
