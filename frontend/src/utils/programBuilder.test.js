import assert from 'node:assert/strict'
import test from 'node:test'
import { changeOrderedItems, expandRepeatDays, filterExercises, repeatOptions, selectedDay } from './programBuilder.js'
import { weekdays } from './presets.js'

test('selection follows its day after reorder and falls back safely after deletion', () => {
  const days = [{ localId: 'push' }, { localId: 'pull' }, { localId: 'legs' }]
  const reordered = changeOrderedItems(days, 'pull', 1)
  assert.deepEqual(reordered.map((day) => [day.localId, day.order]), [['push', 0], ['legs', 1], ['pull', 2]])
  assert.equal(selectedDay(reordered, 'pull').localId, 'pull')
  assert.equal(selectedDay(changeOrderedItems(reordered, 'pull', 0), 'pull').localId, 'push')
  assert.equal(selectedDay([], 'pull'), null)
  assert.equal(changeOrderedItems(reordered, 'unknown', 1), reordered)
  assert.equal(changeOrderedItems(reordered, 'push', -1), reordered)
})

test('exercise filtering keeps the full library and excludes exercises only for the current day', () => {
  const library = Array.from({ length: 18 }, (_, id) => ({ id, name: 'Press ' + id }))
  assert.equal(filterExercises(library, [], '').length, 18)
  assert.deepEqual(filterExercises(library, [17], ' PRESS 17 '), [])
  assert.deepEqual(filterExercises(library, [], ' PRESS 17 '), [library[17]])
})

test('a repeat inherits the current routine with fresh database IDs and leaves its source intact', () => {
  const push = { id: 15, localId: 'push', day_of_week: 'monday', repeatOn: 'thursday', exercises: [{ id: 8, exercise_id: 19, target_sets: 4 }] }
  const pull = { id: 16, localId: 'pull', day_of_week: 'tuesday', repeatOn: 'friday', exercises: [] }
  assert.deepEqual(repeatOptions([push, pull], push, weekdays), ['wednesday', 'thursday', 'saturday', 'sunday'])
  const days = expandRepeatDays([push, pull])
  assert.deepEqual(days.map((day) => day.day_of_week), ['monday', 'tuesday', 'thursday', 'friday'])
  assert.equal(days[2].id, null)
  assert.notEqual(days[2].localId, days[0].localId)
  assert.deepEqual(days[2].exercises, [{ id: null, exercise_id: 19, target_sets: 4 }])
  assert.equal(push.exercises[0].id, 8)
})
