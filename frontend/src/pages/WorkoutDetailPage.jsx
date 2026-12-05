import { getApiMessage } from '../api/errors.js'
import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { getWorkout } from '../api/workouts.js'
import ErrorMessage from '../components/ErrorMessage.jsx'
import LoadingSpinner from '../components/LoadingSpinner.jsx'
import PageHeader from '../components/PageHeader.jsx'
import { useAuth } from '../context/useAuth.js'
import { displayWeight, formatDate, formatDuration, formatVolume } from '../utils/format.js'


function WorkoutDetailPage() {
  const { sessionId } = useParams()
  return <WorkoutDetail key={sessionId} sessionId={sessionId} />
}

function WorkoutDetail({ sessionId }) {
  const { user } = useAuth()
  const unit = user.preferred_weight_unit || 'kg'
  const [workout, setWorkout] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [error, setError] = useState('')
  const location = useLocation()

  useEffect(() => {
    const request = new AbortController()
    getWorkout(sessionId, request.signal).then((result) => {
      if (!request.signal.aborted) setWorkout(result)
    }).catch((error) => {
      if (!request.signal.aborted) setError(getApiMessage(error, 'The completed workout could not be loaded.'))
    }).finally(() => {
      if (!request.signal.aborted) setLoading(false)
    })
    return () => request.abort()
  }, [sessionId, loadAttempt])

  function reload() {
    setLoading(true)
    setError('')
    setLoadAttempt((attempt) => attempt + 1)
  }

  const justCompleted = location.state?.justCompleted

  if (loading) return <main className="app-page"><LoadingSpinner label="Loading workout details..." /></main>

  return (
    <main className="app-page">
      <PageHeader
        title={justCompleted && workout ? `${workout.name} complete` : workout?.name || 'Workout details'}
        description={workout ? `${formatDate(workout.started_at)} · ${formatDuration(workout.duration_seconds)}` : ''}
        actions={!justCompleted && <Link className="button button-secondary" to="/history">Back to History</Link>}
      />
      {location.state?.message && <p className="status-banner success" role="status">{location.state.message}</p>}
      <ErrorMessage message={error} onRetry={reload} />

      {workout && (
        <>
          <section className="workout-summary-grid compact-summary">
            <div><span>Total volume</span><strong>{formatVolume(workout.total_volume, unit)}</strong></div>
            <div><span>Completed sets</span><strong>{workout.completed_sets_count}</strong></div>
          </section>
          {justCompleted && <div className="saved-workout-actions">
            <p className="session-confirmation" role="status">Workout saved to your history and progress.</p>
            <Link className="button button-primary" to="/dashboard" replace>Back to Home</Link>
            <a className="button button-secondary" href="#saved-exercises">View workout</a>
          </div>}
          {workout.notes && <section className="workout-notes"><span>Workout notes</span><p>{workout.notes}</p></section>}
          <div className="history-exercise-stack" id="saved-exercises">
            {workout.exercises.map((exercise) => (
              <details className="history-exercise-card" key={exercise.id}>
                <summary>{exercise.exercise_name} · {exercise.sets.filter((item) => item.is_completed).length} sets</summary>
                {exercise.notes && <p>{exercise.notes}</p>}
                <div className="history-set-lines">{exercise.sets.map((workoutSet) => <span className={workoutSet.is_completed ? 'completed' : ''} key={workoutSet.id}>{workoutSet.is_completed ? `${displayWeight(workoutSet.weight, unit).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${unit} × ${workoutSet.reps}` : `Set ${workoutSet.set_number} incomplete`}</span>)}</div>
              </details>
            ))}
          </div>
        </>
      )}
    </main>
  )
}

export default WorkoutDetailPage
