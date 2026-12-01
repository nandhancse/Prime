import assert from 'node:assert/strict'
import test from 'node:test'
import { draftPayload, nextWorkoutDay, readSetDraft, restoreSetDrafts, secondsRemaining, sessionDraftPrefix, storeSetDraft } from './workoutDraft.js'
import { localDateValue } from './format.js'

test('browser drafts are isolated by user, workout and set and removed after saving', async () => {
  const storage = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
  })
  try {
    const prefix = sessionDraftPrefix(10, 20)
    const key = prefix + 30
    const value = { weight: '42.50', reps: '8', unit: 'kg' }
    await storeSetDraft(key, JSON.stringify(value))
    await restoreSetDrafts(prefix)
    assert.deepEqual(readSetDraft(key), value)
    assert.equal(readSetDraft(sessionDraftPrefix(11, 20) + 30), null)
    assert.equal(readSetDraft(sessionDraftPrefix(10, 21) + 30), null)
    await storeSetDraft(key, null)
    assert.equal(readSetDraft(key), null)
  } finally {
    delete globalThis.localStorage
  }
})

test('workout weight is stored in kg and reps are whole nonnegative numbers', () => {
  assert.deepEqual(draftPayload({ weight: '220.46', reps: '8' }, 'lb'), { weight: 100, reps: 8 })
  assert.deepEqual(draftPayload({ weight: '', reps: '' }, 'kg'), { weight: 0, reps: 0 })
  assert.throws(() => draftPayload({ weight: '5', reps: '1.5' }, 'kg'), /whole number/)
  assert.throws(() => draftPayload({ weight: '-1', reps: '8' }, 'kg'), /valid weight/)
})

test('rest timer catches up after background suspension and clamps at zero', () => {
  assert.equal(secondsRemaining(90000, 65001), 25)
  assert.equal(secondsRemaining(90000, 92000), 0)
})

test('next workout rotates flexible days and skips rest or empty days', () => {
  const day = (id, day_of_week = 'flexible', fields = {}) => ({ id, day_of_week, exercises: [1], ...fields })
  const monday = new Date(2026, 10, 30, 23, 55)
  const days = [day(1), day(2, 'flexible', { is_rest_day: true }), day(3), day(4, 'flexible', { exercises: [] })]
  assert.equal(nextWorkoutDay(days, 1, undefined, monday).id, 3)
  assert.equal(nextWorkoutDay(days, 3, undefined, monday).id, 1)
  assert.equal(nextWorkoutDay([day(1, 'friday'), day(3, 'wednesday')], null, null, monday).id, 3)
  assert.equal(nextWorkoutDay([day(1), day(3, 'monday')], null, null, monday).id, 3)
  assert.equal(nextWorkoutDay([day(1), day(3, 'monday')], 3, localDateValue(monday), monday).id, 1)
})
