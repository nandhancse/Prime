import { useMemo, useState } from 'react'
import { filterExercises } from '../utils/programBuilder.js'
import ErrorMessage from './ErrorMessage.jsx'
import LoadingSpinner from './LoadingSpinner.jsx'


function ExerciseSelector({ library, excludedIds, onRetry, onSelect }) {
  const [search, setSearch] = useState('')
  const { exercises, loading, error } = library
  const filtered = useMemo(
    () => filterExercises(exercises, excludedIds, search),
    [excludedIds, exercises, search],
  )

  if (loading) return <LoadingSpinner label="Loading exercises..." />
  if (error) return <div><ErrorMessage message={error} /><button className="text-button" type="button" onClick={onRetry}>Retry loading exercises</button></div>
  if (!exercises.length) return <p>The exercise library is empty. Add a custom exercise from Exercises.</p>

  return (
    <div className="exercise-selector">
      <label>
        <span>Search the exercise library</span>
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Type an exercise name" />
      </label>
      <div className="selector-results">
        {filtered.map((exercise) => (
          <button key={exercise.id} type="button" onClick={() => onSelect(exercise)}>
            <strong>{exercise.name}</strong>
            <span>{exercise.primary_muscle?.name || 'Muscle'} · {exercise.equipment?.name || 'Equipment'}</span>
          </button>
        ))}
        {filtered.length === 0 && <p>{search.trim() ? 'No unassigned exercises match your search.' : 'All available exercises are already on this day.'}</p>}
      </div>
    </div>
  )
}

export default ExerciseSelector
