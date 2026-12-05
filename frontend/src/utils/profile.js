import { displayWeight, storedWeight } from './format.js'

export const goalOptions = [
  ['muscle_gain', 'Build muscle'],
  ['strength', 'Get stronger'],
  ['fat_loss', 'Lose fat'],
  ['general_fitness', 'General fitness'],
]

export const splitOptions = [
  ['none', 'No current split', 'I want to build one in PRime'],
  ['push_pull_legs', 'Push / Pull / Legs', 'Push, pull and leg-focused sessions'],
  ['upper_lower', 'Upper / Lower', 'Alternating upper and lower body days'],
  ['full_body', 'Full Body', 'Whole-body sessions'],
  ['bro_split', 'Body-part split', 'Chest, back, arms, shoulders, legs, etc.'],
  ['custom', 'Custom', 'I use another structure'],
]

export const hasBodyWeightGoal = (goal) => goal === 'muscle_gain' || goal === 'fat_loss'

export function editableWeight(weight, unit) {
  return weight == null || weight === '' ? '' : String(Number(displayWeight(weight, unit).toFixed(2)))
}

export function profileWeight(weight, unit) {
  if (weight === '' || !Number.isFinite(Number(weight))) return null
  return Number(storedWeight(weight, unit).toFixed(2))
}

export function onboardingErrors(step, form, existingProgramSelected) {
  const errors = {}
  const unit = form.preferred_weight_unit
  if (step === 1) {
    if (!form.display_name.trim()) errors.display_name = 'Enter the name you want PRime to use.'
    if (!form.height_cm || !Number.isFinite(Number(form.height_cm)) || Number(form.height_cm) < 80 || Number(form.height_cm) > 250) {
      errors.height_cm = 'Enter a height between 80 and 250 cm.'
    }
    const weight = profileWeight(form.current_weight_kg, unit)
    if (weight == null || weight < 20 || weight > 500) {
      errors.current_weight_kg = 'Enter your current weight within the supported range.'
    }
  }
  if (step === 2 && hasBodyWeightGoal(form.primary_fitness_goal) && form.target_weight_kg !== '') {
    const target = profileWeight(form.target_weight_kg, unit)
    if (target == null || target < 20 || target > 500) errors.target_weight_kg = 'Enter a target within the supported weight range.'
  }
  if (step === 3 && form.current_training_split === 'custom' && !form.custom_training_split.trim()) {
    errors.custom_training_split = 'Tell us what your current split is called.'
  }
  if (step === 4 && existingProgramSelected === false) errors.program = 'Choose an existing program.'
  return errors
}
