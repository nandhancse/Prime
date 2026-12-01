import assert from 'node:assert/strict'
import test from 'node:test'
import { changeOrderedItems, filterExercises, selectedDay } from './programBuilder.js'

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
