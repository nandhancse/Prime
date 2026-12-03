import { useEffect, useState } from 'react'
import { getTrainingProgress } from '../api/progress.js'
import { getApiMessage } from '../api/errors.js'
import { formatVolume, formatWeight } from '../utils/format.js'
import { chartPoints, nextTrainingFilters, progressSignals, recommendText, recordTitle, recordValue, shortProgressDate, trainingRanges } from '../utils/progress.js'
import EmptyState from './EmptyState.jsx'
import ErrorMessage from './ErrorMessage.jsx'
import LoadingSpinner from './LoadingSpinner.jsx'
import ProgressChart from './ProgressChart.jsx'


function SessionCard({ title, session, unit }) {
  return (
    <article className="performance-session">
      <h3>{title}</h3>
      {session ? <>
        <p>{shortProgressDate(session.date)} · {session.day_name}</p>
        {session.program_name && <p>{session.program_name}</p>}
        <dl>
          <div>
            <dt>{session.load_type === 'assisted' ? 'Least assistance' : session.load_type === 'bodyweight' ? 'Added weight' : 'Top working weight'}</dt>
            <dd>{session.working_weight_kg == null ? '—' : formatWeight(session.working_weight_kg, unit)}</dd>
          </div>
          <div><dt>Working sets</dt><dd>{session.set_count}</dd></div>
          <div><dt>Total reps</dt><dd>{session.total_reps}</dd></div>
          {session.volume_kg != null && <div><dt>Training volume</dt><dd>{formatVolume(session.volume_kg, unit)} × reps</dd></div>}
          {session.estimated_1rm_kg != null && <div><dt>Estimated 1RM</dt><dd>{formatWeight(session.estimated_1rm_kg, unit)}</dd></div>}
        </dl>
      </> : <p>No earlier session in this selection.</p>}
    </article>
  )
}

function setValue(entry, unit, loadType) {
  if (!entry) return '—'
  if (entry.weight_kg === 0 && loadType === 'bodyweight') return entry.reps + ' reps'
  return formatWeight(entry.weight_kg, unit) + ' × ' + entry.reps
}

function TrainingProgressPanel({ unit }) {
  const [filters, setFilters] = useState({ program: 'active', day: '', exercise: '', range: '4w' })
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const [metric, setMetric] = useState('working_weight_kg')
  const key = JSON.stringify([filters, attempt])
  const current = result?.key === key ? result : null
  const options = result?.options

  useEffect(() => {
    const controller = new AbortController()
    const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== ''))
    getTrainingProgress(params, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ key, options: data, data })
    }).catch((error) => {
      if (!controller.signal.aborted) setResult((previous) => ({
        key, options: previous?.options, error: getApiMessage(error, 'Training progress could not be loaded.'),
      }))
    })
    return () => controller.abort()
  }, [filters, key])

  function change(event) {
    const { name, value } = event.target
    setFilters((previous) => nextTrainingFilters(previous, name, value))
  }

  const data = current?.data
  const latest = data?.latest
  const previous = data?.previous
  const recommendation = recommendText(data?.recommendation)
  const loadLabel = latest?.load_type === 'assisted' ? 'Assistance' : latest?.load_type === 'bodyweight' ? 'Added weight' : 'Weight'
  const availableMetrics = [['working_weight_kg', loadLabel], ['total_reps', 'Repetitions'], ['volume_kg', 'Volume']]
  const metricName = availableMetrics.find(([name]) => name === metric)?.[1]
  const setNumbers = latest ? [...new Set([...(previous?.sets || []), ...latest.sets].map((entry) => entry.number))].sort((a, b) => a - b) : []
  const chartUnit = metric === 'total_reps' ? 'reps' : metric === 'volume_kg' ? unit + ' × reps' : unit
  const selectedExercise = data?.filters.exercise || filters.exercise || options?.filters.exercise || ''

  return (
    <section className="training-progress">
      <div className="progress-panel progress-filters simple-form" aria-label="Training progress filters">
        <label><span>Program</span><select name="program" aria-label="Program" value={filters.program} onChange={change}>
          <option value="active">Active program</option><option value="all">All workouts</option>
          {options?.programs.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
        </select></label>
        <label><span>Workout day</span><select name="day" aria-label="Workout day" value={filters.day} onChange={change}>
          <option value="">All workout days</option>
          {options?.days.map((item) => <option value={item.id} key={item.id}>{item.program_name && (filters.program === 'all' || !options.active_program_id) ? item.program_name + ' · ' : ''}{item.name}</option>)}
        </select></label>
        <label><span>Exercise</span><select name="exercise" aria-label="Exercise" value={selectedExercise} onChange={change}
          disabled={!options?.exercises.length}>
          {!options?.exercises.length && <option value="">No completed exercises</option>}
          {options?.exercises.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
        </select></label>
        <label><span>Time range</span><select name="range" aria-label="Time range" value={filters.range} onChange={change}>
          {trainingRanges.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select></label>
      </div>
      {!current && <LoadingSpinner label="Loading training progress..." />}
      <ErrorMessage message={current?.error} onRetry={() => setAttempt((value) => value + 1)} />
      {data && !latest && <EmptyState title="No completed sets in this selection." message="Finish a workout with working sets or widen your filters to see actual training progress." />}
      {latest && <>
        <section className="progress-panel">
          <h2>{data.exercises.find((item) => item.id === data.filters.exercise)?.name}</h2>
          {data.signals.length > 0 && <ul className="performance-signals" aria-label="Performance changes">
            {data.signals.map((signal) => <li key={signal}>{progressSignals[signal]}</li>)}
          </ul>}
          <div className="performance-sessions">
            <SessionCard title="Latest session" session={latest} unit={unit} />
            <SessionCard title="Previous session" session={previous} unit={unit} />
          </div>
        </section>
        {recommendation && <section className="progress-panel progress-recommendation">
          <h2>Next session</h2><h3>{recommendation.title}</h3><p>{recommendation.detail}</p>
        </section>}
        <div>
          <div className="tabs compact-tabs" aria-label="Chart metric">
            {availableMetrics.map(([value, label]) => <button className={metric === value ? 'active' : ''} key={value}
              type="button" aria-pressed={metric === value} onClick={() => setMetric(value)}>{label}</button>)}
          </div>
          <ProgressChart title={metricName + ' over time (' + chartUnit + ')'} unit={chartUnit}
            data={chartPoints(data.series, metric, unit, latest.load_type)}
            emptyMessage={metric === 'volume_kg' ? 'Weighted sets with a logged load contribute to the volume chart.' : 'There are no recorded values for this metric yet.'} />
        </div>
        <section className="progress-panel">
          <h2>Set-by-set comparison</h2>
          <table className="performance-table">
            <thead><tr><th scope="col">Set</th><th scope="col">Previous</th><th scope="col">Latest</th></tr></thead>
            <tbody>{setNumbers.map((number) => <tr key={number}><th scope="row">{number}</th>
              <td>{setValue(previous?.sets.find((entry) => entry.number === number), unit, previous?.load_type)}</td>
              <td>{setValue(latest.sets.find((entry) => entry.number === number), unit, latest.load_type)}</td>
            </tr>)}</tbody>
          </table>
        </section>
        <section className="progress-panel">
          <h2>Personal records</h2>
          {data.records.length ? <ul className="performance-records">
            {data.records.map((record) => <li key={record.id}><span>{recordTitle(record)} · {shortProgressDate(record.achieved_at)}</span><strong>{recordValue(record, unit)}</strong></li>)}
          </ul> : <p className="progress-note">No saved records in this selection yet.</p>}
        </section>
      </>}
    </section>
  )
}

export default TrainingProgressPanel
