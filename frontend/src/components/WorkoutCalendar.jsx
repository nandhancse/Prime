import { ChevronLeft, ChevronRight, History } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getApiMessage } from '../api/errors.js'
import { getWorkoutCalendar } from '../api/progress.js'
import { localDateValue } from '../utils/format.js'
import ErrorMessage from './ErrorMessage.jsx'
import LoadingSpinner from './LoadingSpinner.jsx'

const states = {
  completed: ['Completed', '✓'], skipped: ['Skipped', '×'], missed: ['Missed', '×'],
  rest: ['Rest day', '–'], scheduled: ['Scheduled', '·'], unplanned: ['No workout scheduled', ''],
}
const columns = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function dateAtNoon(value) {
  return new Date(value + 'T12:00:00')
}

function WorkoutCalendar() {
  const currentMonth = localDateValue().slice(0, 7)
  const [month, setMonth] = useState(currentMonth)
  const [picked, setPicked] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const first = dateAtNoon(month + '-01')
  const loading = result?.month !== month || result?.attempt !== attempt
  const data = !loading ? result.data : null
  const selected = data?.days.find((day) => day.date === (picked || data.today.date)) || data?.days[0]

  useEffect(() => {
    const controller = new AbortController()
    getWorkoutCalendar(month, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ month, attempt, data })
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ month, attempt, error: getApiMessage(error, 'The workout calendar could not be loaded.') })
    })
    return () => controller.abort()
  }, [month, attempt])

  function moveMonth(offset) {
    setMonth(localDateValue(new Date(first.getFullYear(), first.getMonth() + offset, 1, 12)).slice(0, 7))
    setPicked('')
  }

  const monthLabel = first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  return <section className="progress-panel workout-calendar" aria-label="Workout calendar">
    <div className="calendar-heading">
      <div><h2>Workout calendar</h2><p>{monthLabel}</p></div>
      <div className="calendar-navigation">
        <button type="button" className="button button-secondary button-small calendar-arrow" aria-label="Previous month" onClick={() => moveMonth(-1)}><ChevronLeft size={19} aria-hidden="true" /></button>
        <button type="button" className="button button-secondary button-small" onClick={() => { setMonth(currentMonth); setPicked('') }}>Today</button>
        <button type="button" className="button button-secondary button-small calendar-arrow" aria-label="Next month" onClick={() => moveMonth(1)}><ChevronRight size={19} aria-hidden="true" /></button>
      </div>
    </div>
    {loading && <LoadingSpinner label="Loading workout calendar..." />}
    {!loading && <ErrorMessage message={result.error} onRetry={() => setAttempt((value) => value + 1)} />}
    {data && <div className="calendar-grid" role="group" aria-label={monthLabel}>
      {columns.map((name) => <span className="calendar-weekday" key={name}>{name}</span>)}
      {Array.from({ length: (first.getDay() + 6) % 7 }, (_, index) => <span key={index} aria-hidden="true" />)}
      {data.days.map((day) => <button type="button" key={day.date}
        className={`calendar-cell ${day.status}`} aria-pressed={selected.date === day.date}
        aria-current={day.date === data.today.date ? 'date' : undefined}
        aria-label={dateAtNoon(day.date).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }) + ', ' + states[day.status][0]}
        onClick={() => setPicked(day.date)}>
        <span>{Number(day.date.slice(-2))}</span><small aria-hidden="true">{states[day.status][1]}</small>
      </button>)}
    </div>}
    <div className="calendar-legend">
      <span><i className="completed" aria-hidden="true">✓</i> Completed</span><span><i className="skipped" aria-hidden="true">×</i> Skipped or missed</span>
      <span><i className="rest" aria-hidden="true">–</i> Rest</span><span><i className="scheduled" aria-hidden="true">·</i> Scheduled</span>
    </div>
    {selected && <div className="calendar-detail" aria-live="polite">
      <h3>{dateAtNoon(selected.date).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</h3>
      <p>{states[selected.status][0]}{selected.name && selected.status !== 'rest' ? ' · ' + selected.name : ''}</p>
      {selected.workouts.map((workout) => <Link className="button button-secondary button-small" key={workout.id} to={'/history/' + workout.id}>
        <History size={17} aria-hidden="true" /> {workout.name}
      </Link>)}
    </div>}
  </section>
}

export default WorkoutCalendar
