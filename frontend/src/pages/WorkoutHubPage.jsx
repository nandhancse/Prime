import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getPrograms } from '../api/programs.js'
import { getApiMessage } from '../api/errors.js'
import { getActiveWorkout, startWorkout } from '../api/workouts.js'
import EmptyState from '../components/EmptyState.jsx'
import ErrorMessage from '../components/ErrorMessage.jsx'
import LoadingSpinner from '../components/LoadingSpinner.jsx'
import PageHeader from '../components/PageHeader.jsx'


function WorkoutHubPage() {
  const [program, setProgram] = useState(null)
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(null)
  const pending = useRef(false)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  const load = useCallback(async () => {
    try {
      const active = await getActiveWorkout()
      if (active) {
        navigate(`/workout/${active.id}`, { replace: true })
        return
      }
      const programs = await getPrograms()
      setProgram(programs.find((item) => item.is_active) || null)
      setLoaded(true)
    } catch (error) {
      setError(getApiMessage(error, 'Workout could not be loaded.'))
    } finally {
      setLoading(false)
    }
  }, [navigate])

  useEffect(() => { load() }, [load])

  function reload() {
    setLoading(true)
    setError('')
    load()
  }

  async function begin(dayId) {
    if (pending.current) return
    pending.current = true
    setStarting(dayId)
    try {
      const workout = await startWorkout(dayId)
      navigate(`/workout/${workout.id}`)
    } catch (requestError) {
      setError(getApiMessage(requestError, 'Workout could not be started.'))
    } finally {
      pending.current = false
      setStarting(null)
    }
  }

  if (loading) return <main className="app-page narrow-page"><LoadingSpinner label="Loading workout..." /></main>

  return (
    <main className="app-page narrow-page">
      <PageHeader title="Workout" />
      <ErrorMessage message={error} onRetry={reload} />
      {loaded && (!program ? (
        <EmptyState title="No active program" message="Set up a program once, then starting a workout is one tap.">
          <button className="button button-primary" type="button" onClick={() => navigate('/programs/new')}>
            Build my program
          </button>
        </EmptyState>
      ) : (
        <section className="simple-stack">
          <h2>{program.name}</h2>
          {program.days.map((day) => (
            <article className="workout-choice" key={day.id}>
              <div>
                <strong>{day.name}</strong>
                <span>{day.is_rest_day ? 'Rest day' : `${day.exercises.length} exercises`}</span>
              </div>
              {!day.is_rest_day && (
                <button className="button button-primary button-small" type="button" disabled={starting !== null || !day.exercises.length} onClick={() => begin(day.id)}>
                  {starting === day.id ? 'Starting...' : 'Start'}
                </button>
              )}
            </article>
          ))}
        </section>
      ))}
    </main>
  )
}

export default WorkoutHubPage
