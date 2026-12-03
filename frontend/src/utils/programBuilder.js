export function selectedDay(days, id) {
  return days.find((day) => day.localId === id) || days[0] || null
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
