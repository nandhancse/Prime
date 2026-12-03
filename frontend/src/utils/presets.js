export const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

export const groups = {
  Back: ['lats', 'mid-back', 'upper-back', 'lower-back'],
  Biceps: ['curl', 'behind-body-curl'],
  Forearms: ['neutral-curl'],
  Quads: ['squat', 'leg-extension'],
  Hamstrings: ['leg-curl', 'hip-hinge'],
  Calves: ['calves'],
  Abs: ['leg-raise', 'crunch'],
  Glutes: ['glutes'],
  Chest: ['incline-press', 'flat-press', 'chest-accessory'],
  Shoulders: ['front-delts', 'side-delts', 'rear-delts'],
  Triceps: ['overhead-triceps', 'pushdown'],
}

export const slots = {
  lats: ['Lats', 'Back', ['Lat Pulldown', 'Pull-Up', 'Assisted Pull-Up', 'Neutral-Grip Lat Pulldown']],
  'mid-back': ['Mid back', 'Back', ['Seated Cable Row', 'One-Arm Cable Row', 'One-Arm Dumbbell Row']],
  'upper-back': ['Upper back', 'Back', ['Chest-Supported Row', 'Barbell Row', 'Wide-Grip Cable Row', 'Chest-Supported Dumbbell Row', 'T-Bar Row']],
  'lower-back': ['Lower back', 'Back', ['45 Degree Back Extension', 'Machine Back Extension']],
  curl: ['Standard curl', 'Biceps', ['Dumbbell Curl', 'EZ Bar Curl', 'Cable Curl', 'Preacher Curl', 'Barbell Curl']],
  'behind-body-curl': ['Arm-behind-body curl', 'Biceps', ['Bayesian Cable Curl', 'Incline Dumbbell Curl']],
  'neutral-curl': ['Forearm work', 'Forearms', ['Hammer Curl', 'Rope Hammer Curl', 'Reverse Curl', 'Wrist Curl']],
  squat: ['Squat or press', 'Quadriceps', ['Hack Squat', 'Barbell Back Squat', 'Leg Press', 'Smith Machine Squat', 'Bulgarian Split Squat']],
  'leg-extension': ['Leg extension', 'Quadriceps', ['Leg Extension', 'Single-Leg Leg Extension']],
  'leg-curl': ['Leg curl', 'Hamstrings', ['Seated Leg Curl', 'Lying Leg Curl', 'Leg Curl']],
  'hip-hinge': ['Hip hinge', 'Hamstrings', ['Romanian Deadlift', 'Dumbbell Romanian Deadlift']],
  calves: ['Calf raise', 'Calves', ['Standing Calf Raise', 'Seated Calf Raise', 'Leg Press Calf Raise']],
  'leg-raise': ['Leg raise', 'Core', ['Standing Leg Raise', 'Hanging Leg Raise', 'Hanging Knee Raise', 'Captains Chair Knee Raise']],
  crunch: ['Crunch', 'Core', ['Incline Crunch', 'Cable Crunch', 'Machine Crunch', 'Crunch']],
  glutes: ['Glutes', 'Glutes', ['Hip Thrust', 'Bulgarian Split Squat']],
  'incline-press': ['Upper chest press', 'Chest', ['Incline Dumbbell Press', 'Incline Barbell Press', 'Incline Smith Press', 'Incline Machine Press']],
  'flat-press': ['Flat chest press', 'Chest', ['Barbell Bench Press', 'Dumbbell Bench Press', 'Chest Press Machine', 'Push-Up']],
  'chest-accessory': ['Chest accessory', 'Chest', ['Chest Dip', 'Assisted Chest Dip', 'Cable Fly', 'Dumbbell Fly', 'Pec Deck']],
  'front-delts': ['Front delts', 'Shoulders', ['Standing Dumbbell Front Raise', 'Cable Front Raise', 'Plate Front Raise', 'Dumbbell Shoulder Press', 'Machine Shoulder Press', 'Overhead Press', 'Landmine Press']],
  'side-delts': ['Side delts', 'Shoulders', ['Cable Lateral Raise', 'Lateral Raise', 'Machine Lateral Raise']],
  'rear-delts': ['Rear delts', 'Shoulders', ['Chest-Supported Rear Delt Fly', 'Reverse Pec Deck', 'Cable Reverse Fly', 'Rear Delt Fly']],
  'overhead-triceps': ['Overhead extension', 'Triceps', ['Overhead Triceps Extension', 'Overhead Rope Triceps Extension', 'Single-Arm Cable Overhead Triceps Extension']],
  pushdown: ['Pushdown', 'Triceps', ['Triceps Pushdown', 'Rope Triceps Pushdown', 'V-Bar Triceps Pushdown']],
}

const pull = [...groups.Back, ...groups.Biceps, ...groups.Forearms]
const legs = [...groups.Quads, 'leg-curl', ...groups.Calves, ...groups.Abs]
const push = [...groups.Chest, ...groups.Shoulders, ...groups.Triceps]
const split = [pull, legs, push]
const names = ['Back, Biceps & Forearms', 'Legs & Abs', 'Chest, Triceps & Shoulders']
const mixed = [
  { lats: 'Pull-Up', 'upper-back': 'Barbell Row', 'behind-body-curl': 'Incline Dumbbell Curl' },
  { squat: 'Leg Press', 'leg-curl': 'Lying Leg Curl', calves: 'Seated Calf Raise', crunch: 'Cable Crunch' },
  { 'incline-press': 'Incline Barbell Press', 'front-delts': 'Dumbbell Shoulder Press',
    'side-delts': 'Lateral Raise', 'rear-delts': 'Reverse Pec Deck', pushdown: 'Rope Triceps Pushdown' },
]
const machines = {
  'mid-back': 'One-Arm Cable Row', 'lower-back': 'Machine Back Extension', curl: 'Cable Curl',
  'neutral-curl': 'Rope Hammer Curl', squat: 'Leg Press', calves: 'Seated Calf Raise',
  'leg-raise': 'Captains Chair Knee Raise', crunch: 'Cable Crunch',
  'incline-press': 'Incline Machine Press', 'flat-press': 'Chest Press Machine',
  'chest-accessory': 'Pec Deck', 'front-delts': 'Machine Shoulder Press', 'rear-delts': 'Reverse Pec Deck',
  'overhead-triceps': 'Overhead Rope Triceps Extension', pushdown: 'Rope Triceps Pushdown',
}

export const presets = [
  { key: 'full', name: 'Your Full Split', description: 'Your back, legs, and push days, repeated twice.' },
  { key: 'mixed', name: 'Mixed Gym Split', description: 'Different lifts in the second half of the week.' },
  { key: 'machines', name: 'Machines & Cables', description: 'Machine presses, cable raises, and supported rows.' },
]

const compounds = new Set(['lats', 'upper-back', 'squat', 'hip-hinge', 'incline-press', 'flat-press'])
const highReps = new Set(['side-delts', 'rear-delts', 'calves', 'leg-raise', 'crunch', 'lower-back'])

export function plannedExercise(exercise, slot, defaultRest = 90) {
  const press = slot === 'front-delts' && exercise.name.includes('Press')
  const compound = compounds.has(slot) || press
  return {
    localId: crypto.randomUUID(), exercise_id: exercise.id, exercise, slot_key: slot,
    target_sets: slot && !compound ? 2 : 3,
    target_reps_min: highReps.has(slot) ? 12 : compound ? 6 : 8,
    target_reps_max: highReps.has(slot) ? 20 : compound ? 10 : 12,
    target_weight: '0', rest_seconds: compound ? Math.max(defaultRest, 120) : defaultRest, notes: '',
  }
}

export function exerciseSlot(item) {
  return item.slot_key || Object.keys(slots).find((key) => slots[key][2].includes(item.exercise.name)) || ''
}

export function exerciseGroup(item) {
  const slot = exerciseSlot(item)
  return Object.keys(groups).find((group) => groups[group].includes(slot))
    || ({ Quadriceps: 'Quads', Core: 'Abs' }[item.exercise.primary_muscle?.name])
    || item.exercise.primary_muscle?.name || 'Other'
}

export function presetProgram(preset, library, defaultRest) {
  const available = new Map(library.filter((exercise) => !exercise.is_custom).map((exercise) => [exercise.name, exercise]))
  const days = weekdays.map((day, index) => {
    const rest = index === 6
    const family = index % 3
    const variants = preset.key === 'machines' ? machines : preset.key === 'mixed' && index >= 3 ? mixed[family] : {}
    let exerciseSlots = rest ? [] : split[family]
    if (preset.key === 'mixed' && index === 4) exerciseSlots = ['squat', 'hip-hinge', 'leg-curl', 'calves', 'crunch']
    if (preset.key === 'mixed' && index === 5) exerciseSlots = ['incline-press', 'front-delts', 'side-delts', 'rear-delts', 'pushdown']
    const exercises = exerciseSlots.map((slot) => {
      const exerciseName = variants[slot] || slots[slot][2][0]
      const exercise = available.get(exerciseName)
      if (!exercise) throw new Error(`The starter library is missing ${exerciseName}. Reload the exercise library and try again.`)
      return plannedExercise(exercise, slot, defaultRest)
    })
    return {
      localId: crypto.randomUUID(), order: index, day_of_week: day,
      name: rest ? 'Rest' : names[family], is_rest_day: rest, exercises,
    }
  })
  return { name: preset.name, description: preset.description, is_active: false, days }
}

export function swapExercise(item, selection, slot, defaultRest) {
  return {
    ...plannedExercise(selection, slot, defaultRest),
    localId: item.localId, order: item.order,
    target_sets: item.target_sets, target_reps_min: item.target_reps_min, target_reps_max: item.target_reps_max,
    rest_seconds: item.rest_seconds,
  }
}
