import { weekdays } from './presets.js'

export function selectedDay(days, id) {
  return days.find((day) => day.localId === id) || days[0] || null
}

function sameWorkout(first, second) {
  const fields = ['exercise_id', 'target_sets', 'target_reps_min', 'target_reps_max', 'rest_seconds', 'slot_key', 'notes']
  return !first.is_rest_day && !second.is_rest_day && first.name.trim() === second.name.trim()
    && first.exercises.length === second.exercises.length
    && first.exercises.every((item, index) => {
      const other = second.exercises[index]
      return Number(item.target_weight ?? 0) === Number(other.target_weight ?? 0)
        && fields.every((field) => String(item[field] ?? '') === String(other[field] ?? ''))
    })
}

export function repeatOptions(days, source) {
  if (source.is_rest_day || !weekdays.includes(source.day_of_week)
    || days.some((day) => day !== source && day.day_of_week === source.day_of_week)) return []
  return weekdays.filter((weekday) => {
    if (weekday === source.day_of_week) return false
    const occupying = days.filter((day) => day !== source && (day.day_of_week === weekday || day.repeatOn === weekday))
    return occupying.length === 0 || (occupying.length === 1 && occupying[0].day_of_week === weekday
      && !occupying[0].repeatOn && sameWorkout(source, occupying[0]))
  })
}

export function setRepeatDay(days, source, weekday) {
  const copy = weekday && days.find((day) => day !== source && day.day_of_week === weekday)
  return days.filter((day) => day !== copy).map((day) => day === source
    ? { ...day, repeatOn: weekday, repeatCopy: copy || day.repeatCopy }
    : day)
}

export function compactRepeatDays(days) {
  let compacted = days
  for (const repeat of days) {
    if (!repeat.repeat_from_weekday) continue
    const sources = compacted.filter((day) => day.day_of_week === repeat.repeat_from_weekday)
    const source = sources[0]
    if (sources.length !== 1 || source.repeat_from_weekday || source.repeatOn
      || !repeatOptions(compacted, source).includes(repeat.day_of_week)
      || !sameWorkout(source, repeat)) continue
    compacted = setRepeatDay(compacted, source, repeat.day_of_week)
  }
  return compacted
}

export function repeatThreeWorkouts(days) {
  const originals = weekdays.slice(0, 3)
  const workouts = days.filter((day) => !day.is_rest_day
    && (day.day_of_week === 'flexible' || originals.includes(day.day_of_week)))
  if (workouts.length !== 3 || workouts.some((day) => day.repeatOn)) return null
  const fixed = workouts.map((day) => day.day_of_week).filter((day) => day !== 'flexible')
  if (new Set(fixed).size !== fixed.length) return null

  const remaining = originals.filter((day) => !fixed.includes(day))
  let repeated = days.map((day) => workouts.includes(day) && day.day_of_week === 'flexible'
    ? { ...day, day_of_week: remaining.shift() }
    : day)

  for (const [index, weekday] of originals.entries()) {
    const source = repeated.find((day) => day.day_of_week === weekday && !day.is_rest_day)
    const destination = weekdays[index + 3]
    if (repeated.filter((day) => day.day_of_week === weekday).length !== 1
      || !repeatOptions(repeated, source).includes(destination)) return null
    repeated = setRepeatDay(repeated, source, destination)
  }
  return repeated
}

export function expandRepeatDays(days) {
  const copies = days.filter((day) => !day.is_rest_day && day.repeatOn).map((day) => ({
    ...day,
    id: day.repeatCopy?.id ?? null,
    localId: `${day.localId}-${day.repeatOn}`,
    day_of_week: day.repeatOn,
    repeat_from_weekday: day.day_of_week,
    repeatOn: '',
    exercises: day.exercises.map((item) => ({
      ...item,
      id: day.repeatCopy?.exercises.find((copy) => copy.exercise_id === item.exercise_id)?.id ?? null,
    })),
  }))
  const scheduled = days.map((day) => ({ ...day, repeat_from_weekday: '' }))
  for (const copy of copies) {
    const weekdayIndex = weekdays.indexOf(copy.day_of_week)
    const nextDay = scheduled.findIndex((day) => weekdays.indexOf(day.day_of_week) > weekdayIndex)
    scheduled.splice(nextDay === -1 ? scheduled.length : nextDay, 0, copy)
  }
  return scheduled
}

export function changeOrderedItems(items, id, direction) {
  const index = items.findIndex((item) => item.localId === id)
  const target = index + direction
  if (index < 0 || (direction && (target < 0 || target >= items.length))) return items

  const next = [...items]
  const [item] = next.splice(index, 1)
  if (direction) next.splice(target, 0, item)
  return next.map((entry, order) => ({ ...entry, order }))
}

export function filterExercises(exercises, excludedIds, search) {
  const query = search.trim().toLowerCase()
  const excluded = new Set(excludedIds)
  return exercises.filter((exercise) => (
    !excluded.has(exercise.id) && [exercise.name, ...(exercise.search_aliases || [])].some((name) => name.toLowerCase().includes(query))
  ))
}
