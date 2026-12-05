import { Capacitor } from '@capacitor/core'
import { ArrowRight, Bell, CalendarDays, ChevronRight, Dumbbell, Flame, Scale, Trophy } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getDashboardAnalytics } from '../api/analytics.js'
import { getApiMessage } from '../api/errors.js'
import { changeTodaySkip, getWorkoutCalendar } from '../api/progress.js'
import { startWorkout } from '../api/workouts.js'
import ErrorMessage from '../components/ErrorMessage.jsx'
import LoadingSpinner from '../components/LoadingSpinner.jsx'
import { useAuth } from '../context/useAuth.js'
import { formatDate, formatDuration, formatWeight, localDateValue } from '../utils/format.js'
import { recordTitle, recordValue } from '../utils/progress.js'
import { nextWorkoutDay } from '../utils/workoutDraft.js'


function currentWeek() {
  const first = new Date()
  first.setHours(12, 0, 0, 0)
  first.setDate(first.getDate() - (first.getDay() + 6) % 7)
  return Array.from({ length: 7 }, (_, offset) => {
    const date = new Date(first)
    date.setDate(first.getDate() + offset)
    return { date, key: localDateValue(date) }
  })
}

function DashboardPage() {
  const { user } = useAuth()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const [changingSkip, setChangingSkip] = useState(false)
  const pendingStart = useRef(false)
  const [error, setError] = useState('')
  const [weekStatuses, setWeekStatuses] = useState(null)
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

  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === 'visible') load()
    }
    load()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [load])

  useEffect(() => {
    if (!data) return undefined
    const request = new AbortController()
    const months = [...new Set(currentWeek().map(({ key }) => key.slice(0, 7)))]
    Promise.all(months.map((month) => getWorkoutCalendar(month, request.signal))).then((results) => {
      if (!request.signal.aborted) setWeekStatuses(new Map(results.flatMap((month) => month.days.map((day) => [day.date, day.status]))))
    }).catch(() => {
      if (!request.signal.aborted) setWeekStatuses(null)
    })
    return () => request.abort()
  }, [data])

  function reload() {
    setLoading(true)
    setError('')
    load()
  }

  const days = data?.active_program?.days || []
  const today = data?.today_workout
  const todayStatus = today?.plan_status
  const todayInactive = ['completed', 'skipped'].includes(todayStatus)
  const nextDay = nextWorkoutDay(
    todayInactive ? days.filter((day) => day.id !== today?.plan?.id) : days,
    data?.last_completed_program_day_id, data?.user_summary?.last_workout_date,
  )
  const flexible = days.some((day) => day.day_of_week === 'flexible' && !day.is_rest_day && day.exercises.length)
  const todayId = todayStatus === 'scheduled' ? today.plan.id : flexible ? nextDay?.id : null
  const showSummary = !data?.active_workout && data?.active_program && (!todayId || todayInactive)
  const rest = todayStatus === 'rest' || (todayStatus === 'unplanned' && !flexible)

  async function skip(skipWorkout) {
    if (changingSkip || pendingStart.current) return
    setChangingSkip(true)
    setError('')
    try {
      const updated = await changeTodaySkip(skipWorkout)
      if (skipWorkout) setData((current) => ({ ...current, today_workout: updated }))
      await load()
    } catch (failure) {
      setError(getApiMessage(failure, 'Today’s workout could not be updated.'))
    } finally {
      setChangingSkip(false)
    }
  }

  async function start() {
    if (pendingStart.current) return
    if (data?.active_workout) {
      navigate(`/workout/${data.active_workout.id}`)
      return
    }
    if (!todayId) {
      navigate(data?.has_programs ? '/programs' : '/programs/new')
      return
    }
    pendingStart.current = true
    setStarting(true)
    setError('')
    try {
      const workout = await startWorkout(todayId)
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
  const exerciseCount = days.find((day) => day.id === todayId)?.exercises.length

  return (
    <main className="app-page home-page">
      <header className="prime-topline"><strong>PRime</strong>
        <time dateTime={localDateValue()}>{new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date())}</time>
      </header>

      <ErrorMessage message={error} onRetry={reload} />

      {data && <>
        <section className="today-workout" aria-labelledby="today-workout">
          <h1 id="today-workout">Today’s workout</h1>
          {showSummary ? <>
            <h2>{todayStatus === 'completed' ? 'Workout complete' : todayStatus === 'skipped' ? 'Workout skipped' : rest ? 'Rest day' : 'No workout scheduled'}</h2>
            {(todayInactive ? today?.name : nextDay?.name) && <p>{todayInactive ? today.name : `Next · ${nextDay.name}`}</p>}
            {todayStatus === 'skipped' && <button className="button button-secondary" disabled={changingSkip} type="button" onClick={() => skip(false)}>Undo skip</button>}
            {rest && todayStatus !== 'skipped' && <Link className="button button-secondary" to="/workout">Choose a workout</Link>}
          </> : <>
            <h2>{data.active_workout?.name || today?.plan?.name || nextDay?.name || 'Set up your training'}</h2>
            {exerciseCount > 0 && <p>{exerciseCount} {exerciseCount === 1 ? 'exercise' : 'exercises'}</p>}
            <button className="button button-primary home-primary-action" type="button" onClick={start} disabled={starting || changingSkip}>
              {starting ? 'Starting…' : data.active_workout ? 'Resume workout'
                : needsProgramSetup ? data.has_programs ? 'Choose a program' : 'Create program'
                  : todayId ? 'Start workout' : 'View your program'}
              <ArrowRight size={20} aria-hidden="true" />
            </button>
          </>}
          {!data.active_workout && todayStatus === 'scheduled' && !todayInactive && <details className="prime-disclosure today-options">
            <summary>Workout options</summary>
            <div className="prime-list">
              {Capacitor.getPlatform() === 'android' && <Link to="/settings#workout-reminders"><Bell size={17} aria-hidden="true" /> Set reminder</Link>}
              <button type="button" disabled={changingSkip || starting} onClick={() => skip(true)}>Skip today’s workout</button>
            </div>
          </details>}
        </section>

        <section className="weekly-progress">
          <div><span>This week</span><strong>{weeklyDone} / {weeklyTarget} workouts</strong></div>
          <div className="progress-track" aria-label={`${weeklyDone} of ${weeklyTarget} weekly workouts`}>
            <span style={{ width: `${progress}%` }} />
          </div>
        </section>

        <div className="prime-list home-links">
          <Link to="/progress?view=calendar"><CalendarDays size={19} aria-hidden="true" /><span>Training calendar</span><ChevronRight size={17} aria-hidden="true" /></Link>
          {data.active_program && <Link to={'/programs/' + data.active_program.id}><Dumbbell size={19} aria-hidden="true" /><span>Your program<small>{data.active_program.name}</small></span><ChevronRight size={17} aria-hidden="true" /></Link>}
        </div>
        {weekStatuses && <Link className="home-week" aria-label="Open training calendar" to="/progress?view=calendar">
          {currentWeek().map(({ date, key }) => <span key={key} className={weekStatuses.get(key) || ''} aria-current={key === localDateValue() ? 'date' : undefined}>
            <small>{date.toLocaleDateString(undefined, { weekday: 'short' })}</small><strong>{date.getDate()}</strong>
          </span>)}
        </Link>}
        <details className="prime-disclosure home-history">
          <summary>Recent progress</summary>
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
        </details>
      </>}
    </main>
  )
}

export default DashboardPage
