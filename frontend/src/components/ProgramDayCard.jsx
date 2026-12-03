import { useEffect, useRef, useState } from 'react'
import ExerciseSelector from './ExerciseSelector.jsx'
import { changeOrderedItems } from '../utils/programBuilder.js'
import { exerciseGroup, exerciseSlot, groups, plannedExercise, slots } from '../utils/presets.js'


function ProgramDayCard({ day, index, totalDays, exerciseLibrary, defaultRestSeconds, repeatDay, onRetryLibrary, onExerciseCreated, onChange, onSwap, onMove, onRemove }) {
  const [picker, setPicker] = useState(null)
  const [both, setBoth] = useState(false)
  const [removed, setRemoved] = useState(null)
  const pickerPanel = useRef(null)
  const replacement = picker?.target ? day.exercises.find((item) => item.localId === picker.target) : null
  const repeatItem = picker?.slot && repeatDay?.exercises.find((item) => exerciseSlot(item) === picker.slot)

  useEffect(() => {
    if (!picker) return undefined
    if (picker.slot || picker.target) pickerPanel.current?.scrollIntoView({ block: 'nearest' })
    function closeOnBack(event) {
      event.preventDefault()
      setPicker(null)
    }
    window.addEventListener('prime:native-back', closeOnBack)
    return () => window.removeEventListener('prime:native-back', closeOnBack)
  }, [picker])

  function addExercise(exercise) {
    if (replacement) {
      onSwap(day.localId, replacement.localId, exercise, picker.slot, both && repeatItem ? [repeatDay.localId, repeatItem.localId] : null)
      setPicker(null)
      return
    }
    if (day.exercises.some((item) => item.exercise_id === exercise.id)) return
    onChange({
      ...day,
      exercises: [...day.exercises, { ...plannedExercise(exercise, picker?.slot || '', defaultRestSeconds), order: day.exercises.length }],
    })
    if (picker?.slot) setPicker(null)
  }

  function openPicker(slot = '', target = null) {
    setBoth(false)
    setPicker({ slot, target })
  }

  function toggleGroup(group, selected) {
    if (selected.length) {
      setRemoved({ group, items: selected.map((item) => [day.exercises.indexOf(item), item]) })
      onChange({ ...day, exercises: day.exercises.filter((item) => exerciseGroup(item) !== group) })
      return
    }
    const assigned = new Set(day.exercises.map((item) => item.exercise_id))
    const additions = []
    for (const slot of groups[group]) {
      if (slot === 'hip-hinge') continue
      const exercise = exerciseLibrary.exercises.find((item) => !item.is_custom && item.name === slots[slot][2][0])
      if (exercise && !assigned.has(exercise.id)) additions.push(plannedExercise(exercise, slot, defaultRestSeconds))
    }
    if (!additions.length) openPicker(groups[group][0])
    else onChange({ ...day, exercises: [...day.exercises, ...additions] })
  }

  function updateExercise(exerciseIndex, field, value) {
    onChange({
      ...day,
      exercises: day.exercises.map((exercise, currentIndex) => (
        currentIndex === exerciseIndex ? { ...exercise, [field]: value } : exercise
      )),
    })
  }

  function moveExercise(exerciseIndex, direction) {
    onChange({ ...day, exercises: changeOrderedItems(day.exercises, day.exercises[exerciseIndex].localId, direction) })
  }

  function removeExercise(exerciseIndex) {
    onChange({
      ...day,
      exercises: changeOrderedItems(day.exercises, day.exercises[exerciseIndex].localId, 0),
    })
  }

  return (
    <section className="program-day-card">
      <div className="program-day-heading">
        <div>
          <span className="day-index">Day {index + 1}</span>
          <strong>{day.name || 'Untitled workout day'}</strong>
        </div>
        <div className="reorder-actions">
          <button type="button" onClick={() => onMove(day.localId, -1)} disabled={index === 0} aria-label="Move day up">↑</button>
          <button type="button" onClick={() => onMove(day.localId, 1)} disabled={index === totalDays - 1} aria-label="Move day down">↓</button>
          <button className="danger" type="button" onClick={() => onRemove(day.localId)}>Remove</button>
        </div>
      </div>

      {day.is_rest_day && <p className="inline-empty">Rest day. You can change this in Schedule.</p>}

      {!day.is_rest_day && (
        <div className="day-exercise-builder">
          <details className="muscle-groups">
            <summary>Build by muscle group</summary>
            {Object.entries(groups).map(([group, groupSlots]) => {
              const chosen = day.exercises.filter((item) => exerciseGroup(item) === group)
              return <details key={group} className="muscle-group">
                <summary>{group}<small>{chosen.length ? chosen.length + ' selected' : 'Optional'}</small></summary>
                <div className="muscle-group-actions">
                  {groupSlots.map((slot) => {
                    const item = chosen.find((exercise) => exerciseSlot(exercise) === slot)
                    return <div className="muscle-slot" key={slot}>
                      <span>{slots[slot][0]}{item && <small>{item.exercise.name}</small>}</span>
                      <button type="button" className="text-button" onClick={() => openPicker(slot, item?.localId)}>{item ? 'Swap' : 'Choose'}</button>
                    </div>
                  })}
                  <button className="button button-secondary button-small" type="button" disabled={exerciseLibrary.loading || Boolean(exerciseLibrary.error)} onClick={() => toggleGroup(group, chosen)}>
                    {chosen.length ? 'Skip ' + group : 'Use ' + group + ' defaults'}
                  </button>
                </div>
              </details>
            })}
          </details>
          {removed && <p className="status-banner" role="status">{removed.group} skipped. <button className="text-button" type="button" onClick={() => {
            const currentIds = new Set(day.exercises.map((item) => item.exercise_id))
            const exercises = [...day.exercises]
            for (const [position, item] of removed.items) {
              if (!currentIds.has(item.exercise_id)) exercises.splice(position, 0, item)
            }
            onChange({ ...day, exercises })
            setRemoved(null)
          }}>Undo</button></p>}
          {day.exercises.map((item, exerciseIndex) => (
            <article className="planned-exercise" key={item.localId || item.id}>
              <div className="planned-exercise-heading">
                <div>
                  <span>{slots[exerciseSlot(item)]?.[0] || `Exercise ${exerciseIndex + 1}`}</span>
                  <h3>{item.exercise.name}</h3>
                </div>
                <div className="reorder-actions">
                  <button type="button" onClick={() => openPicker(exerciseSlot(item), item.localId)}>Swap</button>
                  <button type="button" onClick={() => moveExercise(exerciseIndex, -1)} disabled={exerciseIndex === 0}>↑</button>
                  <button type="button" onClick={() => moveExercise(exerciseIndex, 1)} disabled={exerciseIndex === day.exercises.length - 1}>↓</button>
                  <button className="danger" type="button" onClick={() => removeExercise(exerciseIndex)}>Remove</button>
                </div>
              </div>
              <details className="exercise-targets" open={!item.slot_key}>
                <summary>{item.target_sets} sets · {item.target_reps_min}–{item.target_reps_max} reps</summary>
                <div className="exercise-target-grid">
                <label><span>Sets</span><input type="number" min="1" inputMode="numeric" value={item.target_sets} onChange={(event) => updateExercise(exerciseIndex, 'target_sets', event.target.value)} /></label>
                <label><span>Min reps</span><input type="number" min="1" inputMode="numeric" value={item.target_reps_min} onChange={(event) => updateExercise(exerciseIndex, 'target_reps_min', event.target.value)} /></label>
                <label><span>Max reps</span><input type="number" min="1" inputMode="numeric" value={item.target_reps_max} onChange={(event) => updateExercise(exerciseIndex, 'target_reps_max', event.target.value)} /></label>
                </div>
              </details>
              <details className="more-options">
                <summary>More options</summary>
                <div className="form-grid-two">
                  <label><span>Weight (kg)</span><input type="number" min="0" step="0.25" inputMode="decimal" value={item.target_weight} onChange={(event) => updateExercise(exerciseIndex, 'target_weight', event.target.value)} /></label>
                  <label><span>Rest (sec)</span><input type="number" min="0" inputMode="numeric" value={item.rest_seconds} onChange={(event) => updateExercise(exerciseIndex, 'rest_seconds', event.target.value)} /></label>
                </div>
                <label className="notes-field"><span>Notes</span><input value={item.notes} onChange={(event) => updateExercise(exerciseIndex, 'notes', event.target.value)} placeholder="Optional" /></label>
              </details>
            </article>
          ))}

          {picker ? (
            <div className="selector-panel" ref={pickerPanel}>
              <div className="selector-panel-heading">
                <div>
                  <strong>{picker.slot ? slots[picker.slot]?.[0] : replacement ? 'Swap exercise' : 'Add exercises to ' + (day.name || `Day ${index + 1}`)}</strong>
                  <span>{replacement ? 'Choose a replacement for future workouts.' : picker.slot ? 'Choose an exercise for this target.' : 'Tap as many exercises as you want. They are added immediately.'}</span>
                </div>
                <button className="text-button" type="button" onClick={() => setPicker(null)}>Done</button>
              </div>
              {replacement && repeatItem && <label className="switch-row"><span>Update {repeatDay.day_of_week[0].toUpperCase() + repeatDay.day_of_week.slice(1)} too</span>
                <input type="checkbox" checked={both} onChange={(event) => setBoth(event.target.checked)} />
              </label>}
              <ExerciseSelector
                key={picker.target || picker.slot || 'all'}
                library={exerciseLibrary}
                excludedIds={[...day.exercises.map((item) => item.exercise_id), ...(both && repeatItem
                  ? repeatDay.exercises.filter((item) => item !== repeatItem).map((item) => item.exercise_id) : [])]}
                onRetry={onRetryLibrary}
                onSelect={addExercise}
                onCreated={onExerciseCreated}
                selection={slots[picker.slot]}
              />
            </div>
          ) : (
            <button className="add-block-button" type="button" onClick={() => openPicker()}>+ Add exercises to {day.name || `Day ${index + 1}`}</button>
          )}
          {!day.exercises.length && !picker && <button className="text-button" type="button" onClick={() => onChange({ ...day, is_rest_day: true })}>Make this a rest day</button>}
        </div>
      )}
    </section>
  )
}

export default ProgramDayCard
