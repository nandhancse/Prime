ALIASES = {
    '45 Degree Back Extension': ['hyperextensions', 'hyper extension', '45° back extension', 'weighted back extension'],
    'Bayesian Cable Curl': ['bayesian curls', 'baysian curls', 'behind the body cable curl'],
    'Lateral Raise': ['dumbbell lateral raise'],
    'Dumbbell Shoulder Press': ['dumbbell overhead press'],
    'Triceps Pushdown': ['straight bar cable pushdown'],
}


EXERCISES = [
    ('Assisted Pull-Up', 'Back', 'Machine', 'assisted'),
    ('Neutral-Grip Lat Pulldown', 'Back', 'Cable', 'weighted'),
    ('One-Arm Cable Row', 'Back', 'Cable', 'weighted'),
    ('Chest-Supported Row', 'Back', 'Machine', 'weighted'),
    ('Chest-Supported Dumbbell Row', 'Back', 'Dumbbell', 'weighted'),
    ('Wide-Grip Cable Row', 'Back', 'Cable', 'weighted'),
    ('45 Degree Back Extension', 'Back', 'Other', 'bodyweight'),
    ('Machine Back Extension', 'Back', 'Machine', 'weighted'),
    ('Bayesian Cable Curl', 'Biceps', 'Cable', 'weighted'),
    ('Incline Dumbbell Curl', 'Biceps', 'Dumbbell', 'weighted'),
    ('EZ Bar Curl', 'Biceps', 'Barbell', 'weighted'),
    ('Rope Hammer Curl', 'Forearms', 'Cable', 'weighted'),
    ('Reverse Curl', 'Forearms', 'Barbell', 'weighted'),
    ('Wrist Curl', 'Forearms', 'Dumbbell', 'weighted'),
    ('Hack Squat', 'Quadriceps', 'Machine', 'weighted'),
    ('Smith Machine Squat', 'Quadriceps', 'Smith Machine', 'weighted'),
    ('Single-Leg Leg Extension', 'Quadriceps', 'Machine', 'weighted'),
    ('Seated Leg Curl', 'Hamstrings', 'Machine', 'weighted'),
    ('Lying Leg Curl', 'Hamstrings', 'Machine', 'weighted'),
    ('Dumbbell Romanian Deadlift', 'Hamstrings', 'Dumbbell', 'weighted'),
    ('Seated Calf Raise', 'Calves', 'Machine', 'weighted'),
    ('Leg Press Calf Raise', 'Calves', 'Machine', 'weighted'),
    ('Standing Leg Raise', 'Core', 'Bodyweight', 'bodyweight'),
    ('Captains Chair Knee Raise', 'Core', 'Bodyweight', 'bodyweight'),
    ('Hanging Knee Raise', 'Core', 'Bodyweight', 'bodyweight'),
    ('Incline Crunch', 'Core', 'Bodyweight', 'bodyweight'),
    ('Machine Crunch', 'Core', 'Machine', 'weighted'),
    ('Incline Barbell Press', 'Chest', 'Barbell', 'weighted'),
    ('Incline Smith Press', 'Chest', 'Smith Machine', 'weighted'),
    ('Incline Machine Press', 'Chest', 'Machine', 'weighted'),
    ('Chest Dip', 'Chest', 'Bodyweight', 'bodyweight'),
    ('Assisted Chest Dip', 'Chest', 'Machine', 'assisted'),
    ('Dumbbell Fly', 'Chest', 'Dumbbell', 'weighted'),
    ('Pec Deck', 'Chest', 'Machine', 'weighted'),
    ('Standing Dumbbell Front Raise', 'Shoulders', 'Dumbbell', 'weighted'),
    ('Cable Front Raise', 'Shoulders', 'Cable', 'weighted'),
    ('Plate Front Raise', 'Shoulders', 'Other', 'weighted'),
    ('Machine Shoulder Press', 'Shoulders', 'Machine', 'weighted'),
    ('Landmine Press', 'Shoulders', 'Barbell', 'weighted'),
    ('Cable Lateral Raise', 'Shoulders', 'Cable', 'weighted'),
    ('Machine Lateral Raise', 'Shoulders', 'Machine', 'weighted'),
    ('Chest-Supported Rear Delt Fly', 'Shoulders', 'Dumbbell', 'weighted'),
    ('Reverse Pec Deck', 'Shoulders', 'Machine', 'weighted'),
    ('Cable Reverse Fly', 'Shoulders', 'Cable', 'weighted'),
    ('Overhead Rope Triceps Extension', 'Triceps', 'Cable', 'weighted'),
    ('Single-Arm Cable Overhead Triceps Extension', 'Triceps', 'Cable', 'weighted'),
    ('Rope Triceps Pushdown', 'Triceps', 'Cable', 'weighted'),
    ('V-Bar Triceps Pushdown', 'Triceps', 'Cable', 'weighted'),
]


def seed_training_library(apps, database):
    from django.utils.text import slugify

    exercises = apps.get_model('exercises', 'Exercise').objects.using(database)
    muscles = dict(apps.get_model('exercises', 'MuscleGroup').objects.using(database).values_list('name', 'pk'))
    equipment = dict(apps.get_model('exercises', 'Equipment').objects.using(database).values_list('name', 'pk'))
    created = 0
    for name, muscle, gear, load in EXERCISES:
        if exercises.filter(name__iexact=name, is_custom=False).exists():
            continue
        base = slugify(name)
        slug = base
        suffix = 2
        while exercises.filter(slug=slug).exists():
            slug = f'{base}-{suffix}'
            suffix += 1
        exercises.create(name=name, slug=slug, primary_muscle_id=muscles[muscle], equipment_id=equipment[gear], load_type=load)
        created += 1
    return created
