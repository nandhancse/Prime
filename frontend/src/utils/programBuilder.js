export function selectedDay(days, id) {
  return days.find((day) => day.localId === id) || days[0] || null
}

export function repeatOptions(days, source, weekdays) {
  const occupied = new Set(days.flatMap((day) => day === source ? [day.day_of_week] : [day.day_of_week, day.repeatOn]))
  return weekdays.filter((day) => !occupied.has(day))
}

export function expandRepeatDays(days) {
  const copies = days.filter((day) => !day.is_rest_day && day.repeatOn).map((day) => ({
    ...day,
    id: null,
    localId: `${day.localId}-${day.repeatOn}`,
    day_of_week: day.repeatOn,
    repeatOn: '',
    exercises: day.exercises.map((item) => ({ ...item, id: null })),
  }))
  return [...days, ...copies]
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
