import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { getApiMessage } from '../api/errors.js'
import { createExercise, getEquipment, getMuscleGroups } from '../api/exercises.js'
import { filterExercises } from '../utils/programBuilder.js'
import ErrorMessage from './ErrorMessage.jsx'
import LoadingSpinner from './LoadingSpinner.jsx'


function ExerciseSelector({ library, excludedIds, onRetry, onSelect, onCreated, selection }) {
  const [search, setSearch] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [muscleFilter, setMuscleFilter] = useState('')
  const [customOpen, setCustomOpen] = useState(false)
  const { exercises, loading, error } = library
  const groups = useMemo(() => [...new Set(exercises.map((exercise) => exercise.primary_muscle?.name).filter(Boolean))].sort(), [exercises])
  const filtered = useMemo(
    () => filterExercises(
      selection && !showAll
        ? exercises.filter((exercise) => selection[2].includes(exercise.name)
          || (exercise.is_custom && exercise.primary_muscle?.name === selection[1]))
        : exercises.filter((exercise) => !muscleFilter || exercise.primary_muscle?.name === muscleFilter),
      excludedIds, search,
    ),
    [excludedIds, exercises, muscleFilter, search, selection, showAll],
  )

  if (loading) return <LoadingSpinner label="Loading exercises..." />
  if (error) return <div><ErrorMessage message={error} /><button className="text-button" type="button" onClick={onRetry}>Retry loading exercises</button></div>
  return (
    <div className="exercise-selector">
      <label>
        <span>Search the exercise library</span>
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Type an exercise name" />
      </label>
      {selection && <button className="text-button" type="button" onClick={() => setShowAll((value) => !value)}>
        {showAll ? 'Show suggested exercises' : 'Browse full library'}
      </button>}
      {(!selection || showAll) && <label>
        <span>Filter by muscle</span>
        <select aria-label="Filter by muscle" value={muscleFilter} onChange={(event) => setMuscleFilter(event.target.value)}>
          <option value="">All muscle groups</option>
          {groups.map((group) => <option key={group}>{group}</option>)}
        </select>
      </label>}
      <div className="selector-results">
        {filtered.map((exercise) => (
          <button key={exercise.id} type="button" onClick={() => onSelect(exercise)}>
            <span><strong>{exercise.name}</strong><small>{exercise.primary_muscle?.name || 'Muscle'} · {exercise.equipment?.name || 'Equipment'}</small></span>
            <Plus size={18} aria-hidden="true" />
          </button>
        ))}
        {filtered.length === 0 && <p>{!exercises.length ? 'The exercise library is empty.' : search.trim() ? 'No unassigned exercises match your search.' : muscleFilter && (!selection || showAll) ? `No unassigned exercises for ${muscleFilter}.` : selection && !showAll ? 'No suggested exercises available.' : 'All available exercises are already on this day.'}</p>}
      </div>
      {onCreated && !customOpen && <button type="button" className="button button-secondary" onClick={() => setCustomOpen(true)}>+ Custom exercise</button>}
      {customOpen && <QuickExercise name={search} muscle={selection?.[1]} onCancel={() => setCustomOpen(false)} onSave={(exercise) => {
        onCreated(exercise)
        onSelect(exercise)
        setCustomOpen(false)
      }} />}
    </div>
  )
}

function QuickExercise({ name: initialName, muscle, onCancel, onSave }) {
  const [name, setName] = useState(initialName.trim())
  const [options, setOptions] = useState(null)
  const [muscleId, setMuscleId] = useState('')
  const [equipmentId, setEquipmentId] = useState('')
  const [load, setLoad] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([getMuscleGroups(controller.signal), getEquipment(controller.signal)]).then(([muscles, equipment]) => {
      if (controller.signal.aborted) return
      setOptions({ muscles, equipment })
      setMuscleId(muscles.find((item) => item.name === muscle)?.id || '')
      setEquipmentId(equipment.find((item) => item.slug === 'other')?.id || '')
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(getApiMessage(failure, 'Exercise categories could not be loaded.'))
    })
    return () => controller.abort()
  }, [attempt, muscle])

  async function save() {
    if (pending.current || !name.trim() || !muscleId || !equipmentId) return
    pending.current = true
    setSaving(true)
    setError('')
    try {
      const exercise = await createExercise({
        name: name.trim(), primary_muscle_id: Number(muscleId), equipment_id: Number(equipmentId),
        ...(load ? { load_type: load } : {}),
      })
      onSave(exercise)
    } catch (failure) {
      setError(getApiMessage(failure, 'The exercise could not be saved.'))
      setSaving(false)
    } finally {
      pending.current = false
    }
  }

  return <section className="builder-card quick-exercise" aria-label="New custom exercise">
    <ErrorMessage message={error} onRetry={!options ? () => { setError(''); setAttempt((value) => value + 1) } : undefined} />
    {!options && !error && <LoadingSpinner label="Loading exercise categories..." />}
    {options && <>
      <label><span>Custom exercise name</span><input value={name} maxLength={140} onChange={(event) => setName(event.target.value)} /></label>
      <div className="form-grid-two">
        <label><span>Muscle group</span><select value={muscleId} onChange={(event) => setMuscleId(event.target.value)}>
          <option value="">Choose muscle</option>{options.muscles.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label><span>Equipment</span><select value={equipmentId} onChange={(event) => setEquipmentId(event.target.value)}>
          <option value="">Choose equipment</option>{options.equipment.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
      </div>
      <details><summary>How to log it</summary><label><span>Load type</span><select value={load} onChange={(event) => setLoad(event.target.value)}>
        <option value="">Use equipment default</option><option value="weighted">Weighted</option><option value="bodyweight">Bodyweight</option><option value="assisted">Assisted</option>
      </select></label></details>
    </>}
    <div className="card-actions">
      <button type="button" className="button button-primary" disabled={saving || !options || !name.trim() || !muscleId || !equipmentId} onClick={save}>{saving ? 'Saving...' : 'Save & add'}</button>
      <button type="button" className="text-button" onClick={onCancel} disabled={saving}>Cancel</button>
    </div>
  </section>
}

export default ExerciseSelector
