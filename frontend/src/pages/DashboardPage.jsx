import { Flame, Scale, Trophy } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getDashboardAnalytics } from '../api/analytics.js'
import { getApiMessage } from '../api/errors.js'
import { startWorkout } from '../api/workouts.js'
import ErrorMessage from '../components/ErrorMessage.jsx'
import LoadingSpinner from '../components/LoadingSpinner.jsx'
import { useAuth } from '../context/useAuth.js'
import { formatDate, formatDuration, formatWeight } from '../utils/format.js'
import { recordTitle, recordValue } from '../utils/progress.js'
import { nextWorkoutDay } from '../utils/workoutDraft.js'


function DashboardPage() {
  const { user } = useAuth()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const pendingStart = useRef(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  const load = useCallback(async () => {
    try {
      setData(await getDashboardAnalytics())
    } catch (error) {
      setError(getApiMessage(error, 'Home could not be loaded.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  function reload() {
    setLoading(true)
    setError('')
    load()
  }

  const nextDay = nextWorkoutDay(
    data?.active_program?.days || [], data?.last_completed_program_day_id, data?.user_summary?.last_workout_date,
  )

  async function start() {
    if (pendingStart.current) return
    if (data?.active_workout) {
      navigate(`/workout/${data.active_workout.id}`)
      return
    }
    if (!nextDay) {
      navigate(data?.has_programs ? '/programs' : '/programs/new')
      return
    }
    pendingStart.current = true
    setStarting(true)
    setError('')
    try {
      const workout = await startWorkout(nextDay.id)
      navigate(`/workout/${workout.id}`)
    } catch (requestError) {
      setError(getApiMessage(requestError, 'Workout could not be started.'))
    } finally {
      pendingStart.current = false
      setStarting(false)
    }
  }

  if (loading) return <main className="app-page home-page"><LoadingSpinner label="Loading..." /></main>

  const summary = data?.user_summary
  const recent = data?.recent_workouts?.[0]
  const unit = summary?.preferred_weight_unit || user.preferred_weight_unit || 'kg'
  const weeklyTarget = summary?.weekly_workout_target || 1
  const weeklyDone = summary?.weekly_workouts_completed || 0
  const progress = Math.min(100, (weeklyDone / weeklyTarget) * 100)
  const needsProgramSetup = !data?.active_program
  const body = data?.progress_summary?.body
  const record = data?.progress_summary?.recent_records?.[0]
  const streak = summary?.current_streak || 0

  return (
    <main className="app-page home-page">
      <header className="home-greeting">
        <h1>Hi, {summary?.display_name || user.display_name || user.username}</h1>
        <p>Ready to train?</p>
      </header>

      <ErrorMessage message={error} onRetry={reload} />

      {data && <>
        <button className="home-primary-action" type="button" onClick={start} disabled={starting}>
          <span>
            {data?.active_workout
              ? 'Workout in progress'
              : needsProgramSetup
                ? 'First-time setup'
                : nextDay?.name || 'Choose your next session'}
          </span>
          <strong>
            {starting
              ? 'Starting...'
              : data?.active_workout
                ? 'Resume workout'
                : needsProgramSetup
                  ? data.has_programs ? 'Choose a program' : 'Create program'
                  : nextDay ? 'Start workout' : 'View your program'}
          </strong>
        </button>

        {data.active_program && (
          <section className="home-program-card">
            <div>
              <span>Active program</span>
              <h2>{data.active_program.name}</h2>
              {nextDay ? <p>Next · {nextDay.name}</p> : <p>Add a workout day with exercises.</p>}
            </div>
            <Link className="button button-secondary button-small" to={'/programs/' + data.active_program.id}>View</Link>
          </section>
        )}

        <section className="weekly-progress">
          <div><span>This week</span><strong>{weeklyDone} / {weeklyTarget} workouts</strong></div>
          <div className="progress-track" aria-label={`${weeklyDone} of ${weeklyTarget} weekly workouts`}>
            <span style={{ width: `${progress}%` }} />
          </div>
        </section>

        <section className="home-stats" aria-label="Progress summary">
          <div><Flame size={20} aria-hidden="true" /><strong>{streak} {streak === 1 ? 'day' : 'days'}</strong><span>Streak</span></div>
          <div><Trophy size={20} aria-hidden="true" /><strong>Lv. {summary?.xp?.current_level || 1}</strong><span>{(summary?.xp?.total_xp || 0).toLocaleString()} XP</span></div>
          <div><Scale size={20} aria-hidden="true" /><strong>{data?.progress_summary?.latest_body_weight_kg == null ? '—' : formatWeight(data.progress_summary.latest_body_weight_kg, unit)}</strong><span>Weight</span></div>
        </section>

        {body && <section className="home-program-card">
          <div>
            <span>Goal progress</span>
            {body.goal === 'strength' && <><h2>{record ? record.exercise_name : 'Strength'}</h2>
              <p>{record ? recordTitle(record) + ' · ' + recordValue(record, unit) : 'Complete working sets to start tracking strength.'}</p></>}
            {(body.goal === 'fat_loss' || body.goal === 'muscle_gain') && <><h2>{body.latest_kg == null ? 'Body-weight trend' : formatWeight(body.latest_kg, unit)}</h2>
              <p>{body.target_kg == null ? 'Record measurements to follow your body-weight trend.' : 'Target ' + formatWeight(body.target_kg, unit) + (body.target_percentage == null ? '' : ' · ' + body.target_percentage + '% of target change')}</p></>}
            {body.goal === 'general_fitness' && <><h2>Training consistency</h2><p>{weeklyDone} of {weeklyTarget} workouts this week</p></>}
          </div>
          <Link className="button button-secondary button-small" to={body.target_kg != null || body.goal === 'fat_loss' || body.goal === 'muscle_gain' ? '/progress?view=body' : '/progress'}>Progress</Link>
        </section>}

        <section className="last-workout">
          <div className="section-row"><h2>Last workout</h2><Link to="/history">View history →</Link></div>
          {recent ? (
            <Link className="last-workout-link" to={`/history/${recent.id}`}>
              <strong>{recent.name}</strong>
              <span>{formatDate(recent.started_at)} · {formatDuration(recent.duration_seconds)}</span>
            </Link>
          ) : (
            <p className="inline-empty">No workouts yet.</p>
          )}
        </section>
      </>}
    </main>
  )
}

export default DashboardPage
