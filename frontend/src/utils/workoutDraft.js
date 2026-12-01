import { Capacitor, registerPlugin } from '@capacitor/core'
import { localDateValue, storedWeight } from './format.js'

const AndroidDrafts = registerPlugin('WorkoutDrafts')

export const sessionDraftPrefix = (userId, workoutId) => `prime:workout-draft:${userId}:${workoutId}:`

export async function restoreSetDrafts(prefix) {
  if (Capacitor.getPlatform() !== 'android') return
  const { entries } = await AndroidDrafts.loadSession({ prefix })
  for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value)
}

export async function storeSetDraft(key, value) {
  if (value === null) localStorage.removeItem(key)
  else localStorage.setItem(key, value)
  if (Capacitor.getPlatform() === 'android') await AndroidDrafts.save({ key, value })
}

export function readSetDraft(key) {
  try {
    const draft = JSON.parse(localStorage.getItem(key))
    if (typeof draft?.weight === 'string' && typeof draft.reps === 'string') return draft
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
  }
  return null
}

export function draftPayload(draft, unit) {
  const weight = Number(storedWeight(draft.weight, unit).toFixed(2))
  const reps = Number(draft.reps)
  if (!Number.isFinite(weight) || weight < 0 || weight > 999999.99) throw new Error('Enter a valid weight.')
  if (!Number.isInteger(reps) || reps < 0 || reps > 32767) throw new Error('Enter a whole number of reps between 0 and 32767.')
  return { weight, reps }
}

export function secondsRemaining(deadline, now = Date.now()) {
  return Math.max(0, Math.ceil((deadline - now) / 1000))
}

const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

export function nextWorkoutDay(days, lastDayId, lastDate, now = new Date()) {
  const trainable = days.filter((day) => !day.is_rest_day && day.exercises.length)
  const todayIndex = now.getDay()
  const today = trainable.find((day) => day.day_of_week === weekdays[todayIndex] && (
    day.id !== lastDayId || lastDate !== localDateValue(now)
  ))
  if (today) return today

  const last = trainable.findIndex((day) => day.id === lastDayId)
  const rotation = [...trainable.slice(last + 1), ...trainable.slice(0, last + 1)]
  const flexible = rotation.find((day) => day.day_of_week === 'flexible')
  if (flexible) return flexible

  for (let offset = 1; offset <= weekdays.length; offset += 1) {
    const day = trainable.find((item) => item.day_of_week === weekdays[(todayIndex + offset) % weekdays.length])
    if (day) return day
  }
  return null
}
