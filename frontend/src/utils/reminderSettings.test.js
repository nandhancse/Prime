import assert from 'node:assert/strict'
import test from 'node:test'
import { reminderPlan, validTime } from './reminderSettings.js'
import { presetProgram, presets, slots, swapExercise } from './presets.js'

test('a skipped workout leaves future reminders and the weekday override intact', () => {
  const now = new Date(2026, 0, 5, 13)
  const weekly = [
    { weekday: 'monday', name: 'Back' }, { weekday: 'tuesday', name: 'Legs' },
    { weekday: 'sunday', name: 'Rest', rest: true },
  ]
  const notifications = reminderPlan(weekly, { date: '2026-01-05', status: 'skipped' }, {
    enabled: true, time: '16:00', overrides: { tuesday: '18:30' },
  }, now)
  assert.equal(notifications.length, 15)
  assert.equal(notifications[0].schedule.at.getDate(), 6)
  assert.equal(notifications[0].schedule.at.getHours(), 18)
  assert.equal(notifications[0].schedule.at.getMinutes(), 30)
  assert.equal(notifications[1].schedule.at.getDate(), 12)
  assert.equal(notifications[1].schedule.at.getHours(), 16)
  assert.equal(validTime('24:00'), false)
})

test('all presets build private editable copies with six training days and one rest day', () => {
  const names = [...new Set(Object.values(slots).flatMap(([, , options]) => options))]
  const library = names.map((name, id) => ({ name, id: id + 1 }))
  for (const preset of presets) {
    const plan = presetProgram(preset, library, 90)
    assert.equal(plan.days.length, 7)
    assert.equal(plan.days.filter((day) => day.is_rest_day).length, 1)
    assert.ok(plan.days.slice(0, 6).every((day) => day.exercises.length > 0))
  }
  const item = { ...presetProgram(presets[0], library, 90).days[0].exercises[0], id: 22, target_weight: '40' }
  const replacement = swapExercise(item, library.find((exercise) => exercise.name === 'Pull-Up'), 'lats')
  assert.equal(replacement.id, undefined)
  assert.equal(replacement.target_weight, '0')
  assert.equal(replacement.localId, item.localId)
  assert.equal(replacement.slot_key, 'lats')
})
