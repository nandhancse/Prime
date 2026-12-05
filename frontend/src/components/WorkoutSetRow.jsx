import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Circle, Trash2 } from 'lucide-react'
import { getApiMessage } from '../api/errors.js'
import { displayWeight } from '../utils/format.js'
import { draftPayload, readSetDraft, storeSetDraft } from '../utils/workoutDraft.js'


function WorkoutSetRow({ workoutSet, setCount, draftKey, unit, loadLabel, restSeconds, registerSave, onSave, onCompleted, onRequestRemove, disabled, focused = false, hidden = false }) {
  const [inputs, setInputs] = useState(() => readSetDraft(draftKey) || {
    weight: String(Number(displayWeight(workoutSet.weight, unit).toFixed(2))),
    reps: String(workoutSet.reps),
    unit,
  })
  const [status, setStatus] = useState('')
  const queue = useRef(Promise.resolve())
  const togglePending = useRef(false)
  const saved = useRef(workoutSet)
  const draft = useRef(inputs)

  function updateInput(field, value) {
    const updated = { ...draft.current, [field]: value }
    draft.current = updated
    storeSetDraft(draftKey, JSON.stringify(updated)).catch(() => {
      setStatus('Could not keep an offline copy. Save this set before leaving the workout.')
    })
    setInputs(updated)
  }

  const save = useCallback((changes = {}) => {
    const snapshot = JSON.stringify(draft.current)
    const input = draft.current
    const pending = queue.current.catch(() => undefined).then(async () => {
      let payload
      try {
        payload = draftPayload(input, input.unit || unit)
      } catch (error) {
        setStatus(error.message)
        throw error
      }

      const completion = changes.is_completed ?? input.is_completed
      const completionChanged = completion !== undefined && completion !== saved.current.is_completed
      const unchanged = payload.weight === Number(saved.current.weight) && payload.reps === saved.current.reps
      if (!unchanged || completionChanged) {
        setStatus('Saving...')
        try {
          saved.current = await onSave(workoutSet.id, { ...payload, is_completed: completion })
        } catch (error) {
          setStatus(getApiMessage(error, 'The set could not be saved.'))
          throw error
        }
        setStatus('Saved')
        if (completionChanged && changes.is_completed === true) onCompleted(restSeconds, workoutSet.id)
      }
      if (localStorage.getItem(draftKey) === snapshot) {
        storeSetDraft(draftKey, null).catch(() => setStatus('Set saved. The offline copy could not be cleared.'))
        const { weight, reps, unit } = draft.current
        draft.current = { weight, reps, unit }
      }
      return saved.current
    })
    queue.current = pending
    return pending
  }, [draftKey, onCompleted, onSave, restSeconds, unit, workoutSet.id])

  useEffect(() => registerSave(workoutSet.id, save), [registerSave, save, workoutSet.id])
  useEffect(() => {
    if (readSetDraft(draftKey)) save().catch(() => undefined) // The row shows the error and keeps the draft.
  }, [draftKey, save])

  async function toggleComplete() {
    if (togglePending.current) return
    togglePending.current = true
    const completion = !saved.current.is_completed
    updateInput('is_completed', completion)
    try {
      await save({ is_completed: completion })
    } catch {
      // The row shows the error and retains its draft.
    } finally {
      togglePending.current = false
    }
  }

  function saveOnBlur() {
    save().catch(() => undefined) // The row shows the validation or request error.
  }

  return (
    <div hidden={hidden} className={`workout-set-row${workoutSet.is_completed ? ' completed' : ''}${focused ? ' focused-set' : ''}`}>
      <span className="set-number">{focused ? `Set ${workoutSet.set_number} of ${setCount}` : workoutSet.set_number}</span>
      <label>
        <span>{loadLabel || unit.toUpperCase()}</span>
        <input type="number" min="0" step="0.01" inputMode="decimal" value={inputs.weight} disabled={disabled} onChange={(event) => updateInput('weight', event.target.value)} onBlur={saveOnBlur} />
      </label>
      <label>
        <span>Reps</span>
        <input type="number" min="0" inputMode="numeric" value={inputs.reps} disabled={disabled} onChange={(event) => updateInput('reps', event.target.value)} onBlur={saveOnBlur} />
      </label>
      {focused && restSeconds > 0 && <p className="set-rest-label">Rest after set · {restSeconds} sec</p>}
      <button className={workoutSet.is_completed ? 'set-complete-button checked' : 'set-complete-button'} type="button" disabled={disabled} onClick={toggleComplete}>
        {focused ? 'Complete set' : workoutSet.is_completed ? <Check size={20} aria-label="Completed" /> : <Circle size={20} aria-label="Complete set" />}
      </button>
      {workoutSet.is_extra && !workoutSet.is_completed && <button className="set-remove-button" type="button" disabled={disabled} aria-label={`Remove set ${workoutSet.set_number}`} onClick={() => onRequestRemove(workoutSet)}><Trash2 size={18} /></button>}
      {status && <small className={!['Saving...', 'Saved'].includes(status) ? 'save-error' : ''} aria-live="polite">{status}</small>}
    </div>
  )
}

export default WorkoutSetRow
