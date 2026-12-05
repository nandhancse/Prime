import { ArrowLeft, ArrowRight, Check, List, Plus, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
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
  const [restFinished, setRestFinished] = useState(false)
  const [exerciseId, setExerciseId] = useState(null)
  const [overview, setOverview] = useState(false)
  const [editingSets, setEditingSets] = useState(false)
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
      setExerciseId(data.exercises.find((exercise) => exercise.sets.some((item) => !item.is_completed))?.id ?? data.exercises.at(-1)?.id ?? null)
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

  const exercises = workout?.exercises || []
  const exerciseComplete = (exercise) => exercise.sets.length > 0 && exercise.sets.every((item) => item.is_completed)
  const active = exercises.find((exercise) => exercise.id === exerciseId)
    || exercises.find((exercise) => !exerciseComplete(exercise)) || exercises.at(-1)
  const activeIndex = exercises.indexOf(active)
  const nextExercise = exercises.slice(activeIndex + 1).find((exercise) => !exerciseComplete(exercise))
    || exercises.find((exercise) => exercise !== active && !exerciseComplete(exercise))
  const currentSet = active?.sets.find((item) => !item.is_completed)
  const completedCount = exercises.filter(exerciseComplete).length
  const restingExercise = restTimer && exercises.find((exercise) => exercise.sets.some((item) => item.id === restTimer.setId))
  const restSet = restingExercise?.sets.find((item) => item.id === restTimer.setId)
  const showRest = Boolean(restingExercise && (currentSet || exercises.some((exercise) => !exerciseComplete(exercise))))
  const restNextLabel = currentSet && restingExercise === active
    ? `Set ${currentSet.set_number} of ${active.sets.length}` : nextExercise?.exercise_name

  function openExercise(exercise) {
    setExerciseId(exercise.id)
    setOverview(false)
    setEditingSets(false)
    if (exercise !== active) {
      setRestTimer(null)
      setRestFinished(false)
    }
    window.scrollTo(0, 0)
  }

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
      if (!showRest) setRestTimer(null)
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

  async function finishWorkout() {
    if (!beginAction()) return
    try {
      const saves = [...rowSavers.current.entries()]
      const results = await Promise.allSettled(saves.map(([, save]) => save()))
      const failedIndex = results.findIndex((result) => result.status === 'rejected')
      if (failedIndex !== -1) {
        const [setId] = saves[failedIndex]
        const exercise = exercises.find((item) => item.sets.some((set) => set.id === setId))
        if (exercise) {
          openExercise(exercise)
          setRestTimer(null)
          setEditingSets(true)
        }
        setError('Review the highlighted set errors and try finishing again.')
        setFinishOpen(false)
        return
      }
      const completed = await completeWorkout(workout.id)
      navigate(`/history/${completed.id}`, {
        replace: true,
        state: { justCompleted: true },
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
    setFinishOpen(true)
  }

  function requestCancel() {
    if (user.confirm_before_cancel_workout === false) handleCancel()
    else setCancelOpen(true)
  }

  const startRest = useCallback((seconds, setId) => {
    setRestFinished(false)
    if (seconds > 0) setRestTimer({ duration: seconds, key: Date.now(), setId })
  }, [])
  const endRest = useCallback(() => {
    setRestTimer(null)
    setRestFinished(true)
  }, [])
  const skipRest = useCallback(() => setRestTimer(null), [])

  useEffect(() => {
    if (!overview) return undefined
    function onBack(event) {
      if (event.defaultPrevented || finishOpen || cancelOpen || removeTarget) return
      event.preventDefault()
      setOverview(false)
    }
    window.addEventListener('prime:native-back', onBack)
    return () => window.removeEventListener('prime:native-back', onBack)
  }, [cancelOpen, finishOpen, overview, removeTarget])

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
          <header className="session-header">
            {overview
              ? <button className="icon-button" type="button" aria-label="Back to exercise" onClick={() => setOverview(false)}><ArrowLeft size={21} aria-hidden="true" /></button>
              : <Link className="icon-button" to="/dashboard" aria-label="Back to Home"><ArrowLeft size={21} aria-hidden="true" /></Link>}
            <div><h1>{workout.name}</h1><span>{formatDuration(elapsed)}</span></div>
            <button className="icon-button" type="button" aria-label={overview ? 'Close workout overview' : 'View workout'} onClick={() => setOverview(!overview)}>
              {overview ? <X size={21} aria-hidden="true" /> : <List size={21} aria-hidden="true" />}
            </button>
          </header>

          {overview && <section className="session-overview" aria-label="Workout overview">
            <h2>Your workout</h2>
            <p>{completedCount} of {exercises.length} exercises complete</p>
            <progress value={completedCount} max={exercises.length || 1} aria-label="Exercises completed" />
            <div className="prime-list">
              {exercises.map((exercise) => <button type="button" key={exercise.id} disabled={busy} onClick={() => openExercise(exercise)}>
                <span>{exercise.exercise_name}<small>{exerciseComplete(exercise) ? 'Completed' : exercise === active ? 'Current exercise' : 'Upcoming'}</small></span>
                {exerciseComplete(exercise) ? <Check size={19} aria-hidden="true" /> : <ArrowRight size={18} aria-hidden="true" />}
              </button>)}
            </div>
            <button className="button button-primary" type="button" onClick={() => setOverview(false)}>Continue workout</button>
            <button className="button button-secondary" type="button" onClick={requestFinish} disabled={busy}>{incompleteSets ? 'Finish early' : 'Finish workout'}</button>
            <button className="text-button danger" type="button" disabled={busy} onClick={requestCancel}>Cancel workout</button>
          </section>}

          <div hidden={overview} className="session-exercises">
            {exercises.map((exercise, index) => {
              const selected = exercise === active
              const focusedSet = selected ? currentSet : null
              const loadLabel = exercise.load_type === 'assisted' ? `Assistance (${unit})`
                : exercise.load_type === 'bodyweight' ? `Added weight (${unit})` : `Weight (${unit})`
              return (
                <section className="session-exercise" key={exercise.id} hidden={!selected}>
                  <header className="session-exercise-heading">
                    <p>Exercise {index + 1} of {exercises.length}</p>
                    <h2>{exercise.exercise_name}</h2>
                    {exercise.target_reps_min > 0 && <p>{exercise.sets.filter((item) => !item.is_extra).length} planned sets · {exercise.target_reps_min === exercise.target_reps_max ? exercise.target_reps_min : `${exercise.target_reps_min}–${exercise.target_reps_max}`} reps</p>}
                    {exercise.previous_performance?.length > 0 && <p className="previous-performance">Previous workout · {exercise.previous_performance.map((item) => `${formatWeight(item.weight, unit)} × ${item.reps}`).join(', ')}</p>}
                    {exercise.notes && <details className="exercise-info"><summary>Notes</summary><p>{exercise.notes}</p></details>}
                  </header>
                  {showRest && selected && <div className="rest-in-flow">
                    {restSet && <p className="session-confirmation"><Check size={19} aria-hidden="true" /> Set {restSet.set_number} saved · {formatWeight(restSet.weight, unit)} × {restSet.reps}</p>}
                    <RestTimer key={restTimer.key} duration={restTimer.duration} startedAt={restTimer.key} onSkip={skipRest} onFinished={endRest} nextLabel={restNextLabel} />
                    <button className="button button-secondary" type="button" onClick={() => setOverview(true)}>View workout</button>
                  </div>}
                  <div hidden={selected && showRest} className="session-sets">
                    {selected && restFinished && <p className="session-confirmation" role="status"><Check size={19} aria-hidden="true" /> Rest finished</p>}
                    {selected && !currentSet && !editingSets && <h3>Exercise complete</h3>}
                    {exercise.sets.map((item) => {
                      const focused = selected && item.id === focusedSet?.id && !editingSets
                      return <div key={item.id}>
                        <div className="session-set-summary" hidden={!selected || editingSets || focused}>
                          <strong>Set {item.set_number}{item.is_extra ? ' · Extra' : ''}</strong>
                          <span>{item.is_completed ? `${formatWeight(item.weight, unit)} × ${item.reps}` : 'Upcoming'}</span>
                          {item.is_completed && <Check size={17} aria-hidden="true" />}
                        </div>
                        <WorkoutSetRow workoutSet={item} setCount={exercise.sets.length} draftKey={draftKey(item.id)} unit={unit} loadLabel={loadLabel}
                          restSeconds={exercise.rest_seconds} registerSave={registerSave} onSave={saveSet}
                          onCompleted={startRest} onRequestRemove={setRemoveTarget} disabled={busy}
                          focused={focused} hidden={!selected || (!focused && !editingSets)} />
                      </div>
                    })}
                    {selected && <div className="session-actions">
                      <button className="button button-secondary button-small" type="button" disabled={busy} onClick={() => handleAddSet(exercise.id)}><Plus size={17} aria-hidden="true" /> Add extra set</button>
                      <button className="button button-secondary button-small" type="button" onClick={() => setEditingSets(!editingSets)}>{editingSets ? 'Done editing' : 'Edit sets'}</button>
                    </div>}
                    {selected && !currentSet && !editingSets && (nextExercise ? <>
                      <p className="session-next">Up next <strong>{nextExercise.exercise_name}</strong></p>
                      <button className="button button-primary" type="button" onClick={() => openExercise(nextExercise)}>Next exercise <ArrowRight size={18} aria-hidden="true" /></button>
                    </> : <button className="button button-primary" type="button" onClick={requestFinish} disabled={busy}>Finish workout</button>)}
                  </div>
                </section>
              )
            })}
            {exercises.length === 0 && <button className="button button-primary" type="button" onClick={requestFinish} disabled={busy}>Finish workout</button>}
          </div>
        </>
      )}

      <ConfirmModal open={finishOpen} title="Finish workout?"
        message={incompleteSets && user.confirm_before_incomplete_workout !== false
          ? `${incompleteSets} planned ${incompleteSets === 1 ? 'set is' : 'sets are'} still incomplete. Your completed sets will be saved.`
          : `${completedCount} of ${exercises.length} exercises complete · ${formatDuration(elapsed)}`}
        confirmLabel="Save workout" busy={busy} onCancel={() => setFinishOpen(false)} onConfirm={finishWorkout} />
      <ConfirmModal open={cancelOpen} title="Cancel this workout?" message="The session will be marked cancelled and excluded from normal workout history. It will not be silently deleted." confirmLabel="Cancel workout" danger busy={busy} onCancel={() => setCancelOpen(false)} onConfirm={handleCancel} />
      <ConfirmModal open={Boolean(removeTarget)} title="Remove this set?" message={`Set ${removeTarget?.set_number || ''} will be removed from the active workout.`} confirmLabel="Remove set" danger busy={busy} onCancel={() => setRemoveTarget(null)} onConfirm={handleRemoveSet} />
    </main>
  )
}

export default WorkoutPage
