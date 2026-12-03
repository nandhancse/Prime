import assert from 'node:assert/strict'
import test from 'node:test'
import { chartPoints, nextTrainingFilters, recommendText, recordValue } from './progress.js'
import { editableWeight, onboardingErrors, profileWeight } from './profile.js'

test('weight-unit changes and review preserve canonical kilograms', () => {
  assert.equal(profileWeight(editableWeight(75.5, 'lb'), 'lb'), 75.5)
  assert.equal(profileWeight('', 'lb'), null)
  assert.equal(profileWeight('invalid', 'kg'), null)
})

test('onboarding checks required basics, optional target, custom split and program selection', () => {
  const profile = {
    display_name: 'Jordan', height_cm: 175, current_weight_kg: editableWeight(75, 'lb'),
    preferred_weight_unit: 'lb', target_weight_kg: '', primary_fitness_goal: 'muscle_gain',
    current_training_split: 'custom', custom_training_split: '',
  }
  assert.deepEqual(onboardingErrors(1, profile), {})
  assert.deepEqual(onboardingErrors(2, profile), {})
  assert.ok(onboardingErrors(2, { ...profile, target_weight_kg: '1' }).target_weight_kg)
  assert.ok(onboardingErrors(3, profile).custom_training_split)
  assert.ok(onboardingErrors(4, profile, false).program)
})

test('progress filters clear dependent selections and preserve unrelated filters', () => {
  const current = { program: 'active', day: '5', exercise: '7', range: '4w' }
  assert.deepEqual(nextTrainingFilters(current, 'program', 'all'), { ...current, program: 'all', day: '', exercise: '' })
  assert.deepEqual(nextTrainingFilters(current, 'range', '3m'), { ...current, exercise: '', range: '3m' })
  assert.deepEqual(nextTrainingFilters(current, 'exercise', '8'), { ...current, exercise: '8' })
})

test('charts keep legitimate zero assistance and exclude unavailable values', () => {
  const date = '2026-02-01'
  assert.deepEqual(chartPoints([], 'working_weight_kg', 'kg'), [])
  assert.deepEqual(chartPoints([{ date, working_weight_kg: null }], 'working_weight_kg', 'kg'), [])
  assert.deepEqual(chartPoints([{ date, working_weight_kg: 'no data' }, { date, working_weight_kg: 0 }], 'working_weight_kg', 'kg').map(({ value }) => value), [0])
  assert.equal(chartPoints([{ date, total_reps: 12 }], 'total_reps', 'lb')[0].value, 12)
  const sessions = [
    { date, load_type: 'weighted', working_weight_kg: 80 },
    { date, load_type: 'assisted', working_weight_kg: 20 },
  ]
  assert.deepEqual(chartPoints(sessions, 'working_weight_kg', 'kg', 'assisted').map(({ value }) => value), [20])
})

test('recommendations distinguish building reps from considering a weight increase', () => {
  const target = { target_sets: 2, reps_min: 8, reps_max: 12 }
  assert.match(recommendText({ ...target, kind: 'build_reps' }).detail, /12 reps/)
  assert.match(recommendText({ ...target, kind: 'consider_more_weight' }).detail, /smallest available increment/)
  assert.match(recordValue({ record_type: 'bodyweight_reps', repetitions: 12 }, 'kg'), /^12 reps$/)
})
