import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  addWorkoutSet,
  cancelWorkout,
  completeWorkout,
  getWorkout,
  removeWorkoutSet,
  updateWorkoutSet,
} from '../api/workouts.js'
import { getApiMessage } from '../api/errors.js'
import ConfirmModal from '../components/ConfirmModal.jsx'
import ErrorMessage from '../components/ErrorMessage.jsx'
import LoadingSpinner from '../components/LoadingSpinner.jsx'
import RestTimer from '../components/RestTimer.jsx'
import WorkoutSetRow from '../components/WorkoutSetRow.jsx'
import { useAuth } from '../context/useAuth.js'
import { formatDuration, formatWeight } from '../utils/format.js'
import { restoreSetDrafts, sessionDraftPrefix, storeSetDraft } from '../utils/workoutDraft.js'


function WorkoutPage() {
  const { sessionId } = useParams()
  return <WorkoutSession key={sessionId} sessionId={sessionId} />
}

function WorkoutSession({ sessionId }) {
  const [workout, setWorkout] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [now, setNow] = useState(Date.now)
  const [finishOpen, setFinishOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [removeTarget, setRemoveTarget] = useState(null)
  const [restTimer, setRestTimer] = useState(null)
  const pendingAction = useRef(false)
  const rowSavers = useRef(new Map())
  const navigate = useNavigate()
  const { user } = useAuth()
  const unit = user.preferred_weight_unit || 'kg'
  const draftPrefix = sessionDraftPrefix(user.id, sessionId)

  const [loadAttempt, setLoadAttempt] = useState(0)
  const loadWorkout = useCallback(async (signal) => {
    try {
      const data = await getWorkout(sessionId, signal)
      if (signal.aborted) return
      if (data.status === 'completed') {
        navigate(`/history/${data.id}`, { replace: true })
        return
      }
      if (data.status === 'cancelled') {
        navigate('/dashboard', { replace: true })
        return
      }
      try {
        await restoreSetDrafts(draftPrefix)
      } catch {
        if (!signal.aborted) setError('Local workout edits could not be recovered. Your saved sets are available.')
      }
      if (signal.aborted) return
      setWorkout(data)
      setNow(Date.now())
    } catch (error) {
      if (!signal.aborted) setError(getApiMessage(error, 'The workout session could not be loaded.'))
    } finally {
      if (!signal.aborted) setLoading(false)
    }
  }, [draftPrefix, navigate, sessionId])

  useEffect(() => {
    const controller = new AbortController()
    loadWorkout(controller.signal)
    return () => controller.abort()
  }, [loadWorkout, loadAttempt])

  useEffect(() => {
    if (!workout?.started_at) return undefined
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [workout?.started_at])

  const elapsed = workout ? Math.max(0, Math.floor((now - Date.parse(workout.started_at)) / 1000)) : 0

  const incompleteSets = useMemo(
    () => workout?.exercises.reduce(
      (total, exercise) => total + exercise.sets.filter((item) => !item.is_completed && !item.is_extra).length,
      0,
    ) || 0,
    [workout],
  )

  function replaceSet(setId, nextSet) {
    setWorkout((current) => ({
      ...current,
      exercises: current.exercises.map((exercise) => ({
        ...exercise,
        sets: exercise.sets.map((item) => item.id === setId ? nextSet : item),
      })),
    }))
  }

  const saveSet = useCallback(async (setId, data) => {
    const updated = await updateWorkoutSet(setId, data)
    replaceSet(setId, updated)
    return updated
  }, [])

  const registerSave = useCallback((setId, save) => {
    rowSavers.current.set(setId, save)
    return () => rowSavers.current.delete(setId)
  }, [])

  function beginAction() {
    if (pendingAction.current) return false
    pendingAction.current = true
    setBusy(true)
    setError('')
    return true
  }

  function endAction() {
    pendingAction.current = false
    setBusy(false)
  }

  async function handleAddSet(exerciseId) {
    if (!beginAction()) return
    try {
      const created = await addWorkoutSet(exerciseId)
      setWorkout((current) => ({
        ...current,
        exercises: current.exercises.map((exercise) => (
          exercise.id === exerciseId
            ? { ...exercise, sets: [...exercise.sets, created] }
            : exercise
        )),
      }))
    } catch (error) {
      setError(getApiMessage(error, 'The extra set could not be added.'))
    } finally {
      endAction()
    }
  }

  async function handleRemoveSet() {
    if (!removeTarget || !beginAction()) return
    try {
      await removeWorkoutSet(removeTarget.id)
      clearDraft(removeTarget.id)
      setWorkout((current) => ({
        ...current,
        exercises: current.exercises.map((exercise) => ({
          ...exercise,
          sets: exercise.sets.filter((item) => item.id !== removeTarget.id),
        })),
      }))
      setRemoveTarget(null)
    } catch (error) {
      setError(getApiMessage(error, 'The set could not be removed.'))
      setRemoveTarget(null)
    } finally {
      endAction()
    }
  }

  async function finishWorkout(confirmIncomplete = false) {
    if (!beginAction()) return
    try {
      const results = await Promise.allSettled([...rowSavers.current.values()].map((save) => save()))
      if (results.some((result) => result.status === 'rejected')) {
        setError('Review the set errors and try finishing again.')
        setFinishOpen(false)
        return
      }
      const hasIncomplete = results.some((result) => result.value && !result.value.is_extra && !result.value.is_completed)
      if (hasIncomplete && !confirmIncomplete && user.confirm_before_incomplete_workout !== false) {
        setFinishOpen(true)
        return
      }
      const completed = await completeWorkout(workout.id)
      navigate(`/history/${completed.id}`, {
        replace: true,
        state: { message: 'Workout completed. Strong work.' },
      })
    } catch (error) {
      setError(getApiMessage(error, 'The workout could not be completed.'))
      setFinishOpen(false)
    } finally {
      endAction()
    }
  }

  async function handleCancel() {
    if (!beginAction()) return
    try {
      await cancelWorkout(workout.id)
      rowSavers.current.forEach((_, setId) => clearDraft(setId))
      navigate('/dashboard', { replace: true })
    } catch (error) {
      setError(getApiMessage(error, 'The workout could not be cancelled.'))
      setCancelOpen(false)
    } finally {
      endAction()
    }
  }

  function requestFinish() {
    finishWorkout()
  }

  function requestCancel() {
    if (user.confirm_before_cancel_workout === false) handleCancel()
    else setCancelOpen(true)
  }

  const startRest = useCallback((seconds) => {
    if (seconds > 0) setRestTimer({ duration: seconds, key: Date.now() })
  }, [])

  function draftKey(setId) {
    return `${draftPrefix}${setId}`
  }

  function clearDraft(setId) {
    storeSetDraft(draftKey(setId), null).catch(() => {
      console.warn('The saved workout’s local draft could not be cleared.')
    })
  }

  if (loading) return <main className="workout-page"><LoadingSpinner label="Loading active workout..." /></main>

  return (
    <main className={`workout-page${user.compact_workout_layout ? ' compact' : ''}`}>
      <ErrorMessage message={error} onRetry={workout ? undefined : () => {
        setError('')
        setLoading(true)
        setLoadAttempt((current) => current + 1)
      }} />
      {workout && (
        <>
          <header className="workout-header">
            <div>
              <h1>{workout.name}</h1>
              <p><strong>{formatDuration(elapsed)}</strong></p>
            </div>
            <div className="workout-header-actions">
              <button className="button button-primary" type="button" onClick={requestFinish} disabled={busy}>Finish</button>
              <button className="text-button danger" type="button" disabled={busy} onClick={requestCancel}>Cancel</button>
            </div>
          </header>

          <div className="workout-exercise-stack">
            {workout.exercises.map((exercise, index) => {
              const loadLabel = exercise.load_type === 'assisted' ? 'Assist (' + unit + ')'
                : exercise.load_type === 'bodyweight' ? 'Added (' + unit + ')' : unit.toUpperCase()
              return (
                <section className="workout-exercise-card" key={exercise.id}>
                  <div className="workout-exercise-heading">
                    <div>
                      <span>Exercise {index + 1}</span>
                      <h2>{exercise.exercise_name}</h2>
                      {exercise.previous_performance?.length > 0 && <p className="previous-performance">Previous: {exercise.previous_performance.map((item) => `${formatWeight(item.weight, unit).replace(` ${unit}`, '')} × ${item.reps}`).join(', ')}</p>}
                      {exercise.notes && <details className="exercise-info"><summary>Notes</summary><p>{exercise.notes}</p></details>}
                    </div>
                  </div>
                  <div className="set-table-heading"><span>Set</span><span>{loadLabel}</span><span>Reps</span><span>Done</span><span /></div>
                  <div className="workout-sets">
                    {exercise.sets.map((workoutSet) => (
                      <WorkoutSetRow key={workoutSet.id} workoutSet={workoutSet} draftKey={draftKey(workoutSet.id)} unit={unit} loadLabel={loadLabel} restSeconds={exercise.rest_seconds} registerSave={registerSave} onSave={saveSet} onCompleted={startRest} onRequestRemove={setRemoveTarget} disabled={busy} />
                    ))}
                  </div>
                  <button className="add-set-button" type="button" disabled={busy} onClick={() => handleAddSet(exercise.id)}>+ Add Set</button>
                </section>
              )
            })}
          </div>

          <div className="workout-mobile-finish">
            <div><span>Elapsed</span><strong>{formatDuration(elapsed)}</strong></div>
            <button className="button button-primary" type="button" onClick={requestFinish} disabled={busy}>Finish</button>
          </div>
        </>
      )}

      <ConfirmModal open={finishOpen} title="Finish with incomplete sets?" message={`${incompleteSets} planned ${incompleteSets === 1 ? 'set is' : 'sets are'} still incomplete. You can return to the workout or complete it now.`} confirmLabel="Complete anyway" busy={busy} onCancel={() => setFinishOpen(false)} onConfirm={() => finishWorkout(true)} />
      <ConfirmModal open={cancelOpen} title="Cancel this workout?" message="The session will be marked cancelled and excluded from normal workout history. It will not be silently deleted." confirmLabel="Cancel workout" danger busy={busy} onCancel={() => setCancelOpen(false)} onConfirm={handleCancel} />
      <ConfirmModal open={Boolean(removeTarget)} title="Remove this set?" message={`Set ${removeTarget?.set_number || ''} will be removed from the active workout.`} confirmLabel="Remove set" danger busy={busy} onCancel={() => setRemoveTarget(null)} onConfirm={handleRemoveSet} />
      {restTimer && <RestTimer key={restTimer.key} duration={restTimer.duration} startedAt={restTimer.key} onSkip={() => setRestTimer(null)} />}
    </main>
  )
}

export default WorkoutPage
