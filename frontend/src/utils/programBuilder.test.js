import assert from 'node:assert/strict'
import test from 'node:test'
import { changeOrderedItems, compactRepeatDays, expandRepeatDays, filterExercises, repeatOptions, repeatThreeWorkouts, selectedDay } from './programBuilder.js'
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
  assert.deepEqual(repeatOptions([push, pull], push), ['wednesday', 'thursday', 'saturday', 'sunday'])
  const days = expandRepeatDays([push, pull])
  assert.deepEqual(days.map((day) => day.day_of_week), ['monday', 'tuesday', 'thursday', 'friday'])
  assert.equal(days[2].id, null)
  assert.notEqual(days[2].localId, days[0].localId)
  assert.deepEqual(days[2].exercises, [{ id: null, exercise_id: 19, target_sets: 4 }])
  assert.equal(push.exercises[0].id, 8)
})

test('three flexible workouts can repeat Monday through Saturday with Sunday left as rest', () => {
  const days = ['Push', 'Pull', 'Legs'].map((name) => ({
    name, localId: name, day_of_week: 'flexible', exercises: [],
  }))
  const rest = { name: 'Rest', localId: 'rest', day_of_week: 'sunday', is_rest_day: true, exercises: [] }
  const repeated = repeatThreeWorkouts([...days, rest])
  assert.deepEqual(repeated.map((day) => [day.day_of_week, day.repeatOn]), [
    ['monday', 'thursday'], ['tuesday', 'friday'], ['wednesday', 'saturday'], ['sunday', undefined],
  ])
  assert.deepEqual(expandRepeatDays(repeated).map((day) => day.day_of_week), weekdays)
  assert.equal(repeated[3], rest)
  assert.equal(days[0].day_of_week, 'flexible')
  assert.equal(repeatThreeWorkouts([...days, { ...rest, day_of_week: 'thursday' }]), null)
})

test('explicit repeats reopen as one routine and retain both days and exercise IDs after edits', () => {
  const source = { id: 1, localId: 'source', name: 'Push', day_of_week: 'monday', exercises: [
    { id: 10, exercise_id: 20, target_sets: 3 },
  ] }
  const repeat = { ...source, id: 2, localId: 'repeat', day_of_week: 'thursday', repeat_from_weekday: 'monday', exercises: [
    { ...source.exercises[0], id: 11 },
  ] }
  const [linked] = compactRepeatDays([source, repeat])
  assert.equal(linked.repeatOn, 'thursday')
  const updated = { ...linked, exercises: [{ ...linked.exercises[0], target_sets: 5 }] }
  const result = expandRepeatDays([updated])
  assert.deepEqual(result.map((day) => [day.id, day.exercises[0].id, day.exercises[0].target_sets]), [[1, 10, 5], [2, 11, 5]])
  assert.equal(result[1].repeat_from_weekday, 'monday')
  const different = { ...repeat, exercises: [{ ...repeat.exercises[0], target_sets: 4 }] }
  assert.deepEqual(compactRepeatDays([source, different]), [source, different])
  const independent = { ...repeat, repeat_from_weekday: '' }
  assert.deepEqual(compactRepeatDays([source, independent]), [source, independent])
  assert.ok(repeatOptions([source, independent], source).includes('thursday'))
  assert.ok(!repeatOptions([source, different], source).includes('thursday'))
})

test('the shortcut can link an existing matching six-day week without replacing either workout', () => {
  const days = weekdays.slice(0, 6).map((weekday, index) => ({
    id: index + 1, localId: weekday, day_of_week: weekday, name: ['Push', 'Pull', 'Legs'][index % 3],
    exercises: [{ id: 10 + index, exercise_id: 20 + index % 3, target_sets: 3 }],
  }))
  const repeated = repeatThreeWorkouts(days)
  assert.equal(repeated.length, 3)
  assert.deepEqual(expandRepeatDays(repeated).map((day) => [day.id, day.exercises[0].id]),
    days.map((day) => [day.id, day.exercises[0].id]))
  days[3].exercises[0].target_sets = 5
  assert.equal(repeatThreeWorkouts(days), null)
})
