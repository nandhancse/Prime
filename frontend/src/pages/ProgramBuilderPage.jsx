import { ArrowLeft, ArrowRight, Check, Plus, Repeat2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getExercises } from '../api/exercises.js'
import { getApiMessage } from '../api/errors.js'
import { createProgram, getProgram, updateProgram } from '../api/programs.js'
import ErrorMessage from '../components/ErrorMessage.jsx'
import LoadingSpinner from '../components/LoadingSpinner.jsx'
import PageHeader from '../components/PageHeader.jsx'
import ProgramDayCard from '../components/ProgramDayCard.jsx'
import { useAuth } from '../context/useAuth.js'
import { changeOrderedItems, expandRepeatDays, repeatOptions, selectedDay } from '../utils/programBuilder.js'
import { presetProgram, presets, swapExercise, weekdays } from '../utils/presets.js'


const initialProgram = {
  name: '',
  description: '',
  is_active: false,
  days: [],
}

const weekdayLabel = (day) => day[0].toUpperCase() + day.slice(1)

const steps = [
  {
    label: 'Basics',
    title: 'Name your program',
    description: 'Give the plan a clear name and a short note so it is easy to recognize later.',
  },
  {
    label: 'Schedule',
    title: 'Plan your training week',
    description: 'Add your workout days, choose when they happen, and include rest days if you want them visible.',
  },
  {
    label: 'Exercises',
    title: 'Build each workout',
    description: 'Choose the exercises for every training day, then set your targets. You can fine-tune weight and rest time later.',
  },
  {
    label: 'Review',
    title: 'Review and finish',
    description: 'Check the structure once, choose whether to make it active, and save when it looks right.',
  },
]

function normalizeProgram(program) {
  return {
    ...program,
    days: program.days.map((day) => ({
      ...day,
      localId: crypto.randomUUID(),
      exercises: day.exercises.map((item) => ({
        ...item,
        localId: crypto.randomUUID(),
        exercise_id: item.exercise.id,
      })),
    })),
  }
}

function ProgramBuilderPage() {
  const { programId } = useParams()
  return <ProgramBuilder key={programId || 'new'} programId={programId} />
}

function ProgramBuilder({ programId }) {
  const { user } = useAuth()
  const editing = Boolean(programId)
  const [program, setProgram] = useState(initialProgram)
  const [exerciseLibrary, setExerciseLibrary] = useState({ exercises: [], loading: true, error: '' })
  const [libraryAttempt, setLibraryAttempt] = useState(0)
  const [programAttempt, setProgramAttempt] = useState(0)
  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(editing)
  const [saving, setSaving] = useState(false)
  const savePending = useRef(false)
  const [error, setError] = useState('')
  const [step, setStep] = useState(1)
  const [activeDayId, setActiveDayId] = useState(null)
  const activeDay = selectedDay(program.days, activeDayId)
  const activeDayIndex = program.days.indexOf(activeDay)
  const navigate = useNavigate()
  const currentStep = steps[step - 1]
  const scheduledDays = expandRepeatDays(program.days)
  const repeatWeek = program.days.filter((day) => !day.is_rest_day)
  const canRepeatWeek = repeatWeek.length === 3 && weekdays.slice(0, 3).every((weekday, index) => {
    const source = repeatWeek.find((day) => day.day_of_week === weekday)
    return source && !source.repeatOn && repeatOptions(program.days, source, weekdays).includes(weekdays[index + 3])
  })
  const weekdayIndex = weekdays.indexOf(activeDay?.day_of_week)
  const repeatDay = weekdayIndex >= 0 && weekdayIndex < 6
    ? program.days.find((day) => day.day_of_week === weekdays[(weekdayIndex + 3) % 6] && day.name === activeDay.name && !day.is_rest_day)
    : null

  useEffect(() => {
    const request = new AbortController()
    getExercises({}, request.signal).then((exercises) => {
      if (!request.signal.aborted) setExerciseLibrary({ exercises, loading: false, error: '' })
    }).catch((requestError) => {
      const error = getApiMessage(requestError, 'The exercise library could not be loaded.')
      if (!request.signal.aborted) setExerciseLibrary({ exercises: [], loading: false, error })
    })
    return () => request.abort()
  }, [libraryAttempt])

  useEffect(() => {
    if (!editing) return undefined
    const request = new AbortController()
    getProgram(programId, request.signal).then((existingProgram) => {
      if (!request.signal.aborted) setProgram(normalizeProgram(existingProgram))
    }).catch((requestError) => {
      if (!request.signal.aborted) setLoadError(getApiMessage(requestError, 'The program could not be loaded.'))
    }).finally(() => {
      if (!request.signal.aborted) setLoading(false)
    })
    return () => request.abort()
  }, [editing, programId, programAttempt])

  function retryLibrary() {
    setExerciseLibrary({ exercises: [], loading: true, error: '' })
    setLibraryAttempt((attempt) => attempt + 1)
  }

  function choosePreset(preset) {
    try {
      const draft = presetProgram(preset, exerciseLibrary.exercises, user.default_rest_seconds ?? 90)
      setProgram(draft)
      setActiveDayId(draft.days[0].localId)
      setError('')
      setStep(4)
      window.scrollTo({ top: 0 })
    } catch (failure) {
      setError(failure.message)
    }
  }

  function rememberExercise(exercise) {
    setExerciseLibrary((library) => ({ ...library, exercises: [...library.exercises, exercise] }))
  }

  function replaceExercise(dayId, itemId, exercise, slot, repeat) {
    const targets = new Map([[dayId, itemId], ...(repeat ? [repeat] : [])])
    setProgram((current) => {
      for (const [id, target] of targets) {
        const items = current.days.find((day) => day.localId === id)?.exercises
        if (!items?.some((item) => item.localId === target) || items.some((item) => item.localId !== target && item.exercise_id === exercise.id)) return current
      }
      return {
        ...current,
        days: current.days.map((day) => {
          const target = targets.get(day.localId)
          return target ? {
            ...day,
            exercises: day.exercises.map((item) => item.localId === target ? swapExercise(item, exercise, slot) : item),
          } : day
        }),
      }
    })
  }

  function addDay() {
    setProgram((current) => ({
      ...current,
      days: [
        ...current.days,
        {
          localId: crypto.randomUUID(),
          name: '',
          day_of_week: 'flexible',
          order: current.days.length,
          is_rest_day: false,
          exercises: [],
        },
      ],
    }))
  }

  function updateDay(id, nextDay) {
    setProgram((current) => ({
      ...current,
      days: current.days.map((day) => day.localId === id ? { ...nextDay, order: day.order } : day),
    }))
  }

  function repeatFirstThree() {
    setProgram((current) => ({ ...current, days: current.days.map((day) => {
      const weekday = weekdays.indexOf(day.day_of_week)
      return !day.is_rest_day && weekday >= 0 && weekday < 3 ? { ...day, repeatOn: weekdays[weekday + 3] } : day
    }) }))
  }

  function removeDay(id) {
    setProgram((current) => ({
      ...current,
      days: changeOrderedItems(current.days, id, 0),
    }))
  }

  function moveDay(id, direction) {
    setProgram((current) => ({ ...current, days: changeOrderedItems(current.days, id, direction) }))
  }

  function validateProgram() {
    if (!program.name.trim()) return 'Program name is required.'
    if (program.days.length === 0) return 'Add at least one workout or rest day.'
    for (const day of program.days) {
      if (!day.name.trim()) return 'Every workout day needs a name.'
      if (!day.is_rest_day && day.exercises.length === 0) {
        return `${day.name} needs at least one exercise.`
      }
      for (const item of day.exercises) {
        const minimum = Number(item.target_reps_min)
        const maximum = Number(item.target_reps_max)
        const sets = Number(item.target_sets)
        if (![sets, minimum, maximum].every(Number.isInteger) || sets < 1 || minimum < 1 || maximum < minimum) {
          return `Check the sets and rep range for ${item.exercise.name}.`
        }
        if (Number(item.target_weight) < 0 || Number(item.rest_seconds) < 0) {
          return `Weight and rest time cannot be negative for ${item.exercise.name}.`
        }
      }
    }
    return ''
  }

  function toApiPayload() {
    return {
      name: program.name.trim(),
      description: program.description.trim(),
      is_active: program.is_active,
      days: scheduledDays.map((day, dayIndex) => ({
        id: day.id ?? null,
        name: day.name.trim(),
        day_of_week: day.day_of_week,
        order: dayIndex,
        is_rest_day: day.is_rest_day,
        exercises: day.is_rest_day ? [] : day.exercises.map((item, exerciseIndex) => ({
          id: item.id ?? null,
          exercise_id: item.exercise_id,
          order: exerciseIndex,
          target_sets: Number(item.target_sets),
          target_reps_min: Number(item.target_reps_min),
          target_reps_max: Number(item.target_reps_max),
          target_weight: item.target_weight || '0',
          rest_seconds: Number(item.rest_seconds),
          slot_key: item.slot_key || '',
          notes: item.notes,
        })),
      })),
    }
  }

  async function saveProgram() {
    if (savePending.current) return
    const validationError = validateProgram()
    if (validationError) {
      setError(validationError)
      return
    }

    savePending.current = true
    setSaving(true)
    setError('')
    try {
      const savedProgram = editing
        ? await updateProgram(programId, toApiPayload())
        : await createProgram(toApiPayload())
      navigate(`/programs/${savedProgram.id}`, {
        replace: true,
        state: { message: editing ? 'Program updated.' : 'Program created.' },
      })
    } catch (requestError) {
      setError(getApiMessage(requestError, 'The program could not be saved.'))
    } finally {
      savePending.current = false
      setSaving(false)
    }
  }

  function nextStep() {
    if (step === 1 && !program.name.trim()) {
      setError('Give your program a name before continuing.')
      return
    }
    if (step === 2 && (program.days.length === 0 || program.days.some((day) => !day.name.trim()))) {
      setError('Add and name at least one day before continuing.')
      return
    }
    if (step === 3) {
      const validationError = validateProgram()
      if (validationError) {
        setError(validationError)
        return
      }
    }
    setError('')
    setStep((current) => Math.min(4, current + 1))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function previousStep() {
    setError('')
    setStep((current) => Math.max(1, current - 1))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function goBackToStep(targetStep) {
    if (targetStep >= step) return
    setError('')
    setStep(targetStep)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  if (loading) return <main className="app-page"><LoadingSpinner label="Loading program builder..." /></main>
  if (loadError) return (
    <main className="app-page">
      <ErrorMessage message={loadError} />
      <button className="button button-secondary" type="button" onClick={() => {
        setLoadError('')
        setLoading(true)
        setProgramAttempt((attempt) => attempt + 1)
      }}>Retry loading program</button>
    </main>
  )

  return (
    <main className="app-page builder-page">
      <PageHeader
        eyebrow={editing ? 'Program editor' : 'Program setup'}
        title={editing ? 'Edit program' : 'Build your program'}
        description={editing ? 'Make changes without losing the structure you already built.' : 'A short guided setup. You can change everything later.'}
        actions={<Link className="button button-secondary button-small" to={editing ? `/programs/${programId}` : '/programs'}>Cancel</Link>}
      />

      <ErrorMessage message={error} />

      <form className="program-builder" onSubmit={(event) => event.preventDefault()} noValidate>
        <nav className="builder-progress" aria-label="Program builder progress">
          <div className="builder-progress-copy">
            <span>Step {step} of {steps.length}</span>
            <strong>{currentStep.label}</strong>
          </div>
          <div className="builder-progress-track">
            {steps.map((item, index) => {
              const number = index + 1
              const state = number === step ? 'current' : number < step ? 'complete' : ''
              return (
                <button
                  aria-current={number === step ? 'step' : undefined}
                  aria-label={`Step ${number}: ${item.label}`}
                  className={state}
                  disabled={number > step}
                  key={item.label}
                  onClick={() => goBackToStep(number)}
                  type="button"
                >
                  {number < step ? <Check size={14} strokeWidth={2.6} /> : number}
                </button>
              )
            })}
          </div>
        </nav>

        <section className="builder-stage" aria-labelledby="builder-stage-title">
          <header className="builder-stage-header">
            <span>{currentStep.label}</span>
            <h2 id="builder-stage-title">{currentStep.title}</h2>
            <p>{currentStep.description}</p>
          </header>

          {step === 1 && (
            <div className="builder-card program-basics">
              {!editing && !program.days.length && <section className="preset-picker" aria-label="Program presets">
                <div><h3>Start with a preset</h3><p>Six days planned, with sets and reps ready to go.</p></div>
                {presets.map((preset) => <button className="preset-option" type="button" key={preset.key}
                  disabled={exerciseLibrary.loading || Boolean(exerciseLibrary.error)} onClick={() => choosePreset(preset)}>
                  <span><strong>{preset.name}</strong><small>{preset.description}</small></span><ArrowRight size={18} aria-hidden="true" />
                </button>)}
                <ErrorMessage message={exerciseLibrary.error} onRetry={retryLibrary} />
                <h3>Build your own</h3>
              </section>}
              <label>
                <span>Program name</span>
                <input
                  value={program.name}
                  onChange={(event) => setProgram((current) => ({ ...current, name: event.target.value }))}
                  placeholder="Upper / Lower 4 Day"
                />
              </label>
              <label>
                <span>Description <small>Optional</small></span>
                <textarea
                  rows="3"
                  value={program.description}
                  onChange={(event) => setProgram((current) => ({ ...current, description: event.target.value }))}
                  placeholder="Strength-focused plan for the next 8 weeks"
                />
              </label>
              <div className="builder-tip">
                <strong>Keep it obvious.</strong>
                <span>Use a name you will recognize instantly when you are at the gym.</span>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="builder-card">
              <div className="builder-section-heading">
                <div>
                  <h3>Your week</h3>
                  <p>{scheduledDays.length > program.days.length
                    ? `${scheduledDays.length} days planned · ${repeatWeek.length} workouts to build`
                    : program.days.length ? `${program.days.length} day${program.days.length === 1 ? '' : 's'} added` : 'Nothing added yet'}</p>
                </div>
                <button className="button button-secondary button-small" type="button" onClick={addDay}>
                  <Plus size={17} /> Add day
                </button>
              </div>

              {canRepeatWeek && <button type="button" className="button button-secondary repeat-week-button" onClick={repeatFirstThree}>
                <Repeat2 size={17} aria-hidden="true" /> Repeat Monday–Wednesday on Thursday–Saturday
              </button>}

              {program.days.length === 0 && (
                <button className="add-day-empty" type="button" onClick={addDay}>
                  <Plus size={22} />
                  <strong>Add your first workout day</strong>
                  <span>Give it a name like Push, Pull, Legs, Upper, or Full Body.</span>
                </button>
              )}

              <div className="day-setup-list">
                {program.days.map((day, index) => (
                  <article key={day.localId || day.id}>
                    <div className="day-card-top">
                      <span className="day-number">{index + 1}</span>
                      <div>
                        <strong>{day.name || 'Untitled day'}</strong>
                        <small>{day.is_rest_day ? 'Rest day' : 'Workout day'}</small>
                      </div>
                    </div>
                    <label>
                      <span>Day name</span>
                      <input
                        value={day.name}
                        onChange={(event) => updateDay(day.localId, { ...day, name: event.target.value })}
                        placeholder="Push"
                      />
                    </label>
                    <label>
                      <span>Schedule</span>
                      <select
                        aria-label="Schedule"
                        value={day.day_of_week}
                        onChange={(event) => {
                          const weekday = event.target.value
                          updateDay(day.localId, { ...day, day_of_week: weekday, repeatOn: weekday === day.repeatOn ? '' : day.repeatOn })
                        }}
                      >
                        {['flexible', ...weekdays].map((value) => (
                          <option key={value} value={value} disabled={program.days.some((other) => other !== day && other.repeatOn === value)}>{weekdayLabel(value)}</option>
                        ))}
                      </select>
                    </label>
                    {!day.is_rest_day && <label>
                      <span>Repeat this workout on</span>
                      <select aria-label="Repeat this workout on" value={day.repeatOn || ''} onChange={(event) => updateDay(day.localId, { ...day, repeatOn: event.target.value })}>
                        <option value="">No repeat day</option>
                        {repeatOptions(program.days, day, weekdays).map((value) => <option key={value} value={value}>{weekdayLabel(value)}</option>)}
                      </select>
                    </label>}
                    <label className="switch-row compact-switch">
                      <span>
                        <strong>Rest day</strong>
                        <small>{day.exercises.length ? 'Remove this day’s exercises before marking it as rest.' : 'No exercises will be added to this day.'}</small>
                      </span>
                      <input
                        type="checkbox"
                        checked={day.is_rest_day}
                        disabled={day.exercises.length > 0}
                        onChange={(event) => updateDay(day.localId, { ...day, is_rest_day: event.target.checked, repeatOn: '' })}
                      />
                    </label>
                    <div className="reorder-actions">
                      <button type="button" disabled={index === 0} onClick={() => moveDay(day.localId, -1)}>Move up</button>
                      <button type="button" disabled={index === program.days.length - 1} onClick={() => moveDay(day.localId, 1)}>Move down</button>
                      <button className="danger" type="button" onClick={() => removeDay(day.localId)}>Remove</button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="program-exercise-step">
              <div className="workout-day-tabs" role="tablist" aria-label="Workout days">
                {program.days.map((day, index) => (
                  <button
                    className={activeDay?.localId === day.localId ? 'active' : ''}
                    type="button"
                    role="tab"
                    aria-selected={activeDay?.localId === day.localId}
                    key={day.localId || day.id}
                    onClick={() => setActiveDayId(day.localId)}
                  >
                    <span>{day.name || `Day ${index + 1}`}</span>
                    <small>{day.day_of_week !== 'flexible' && <>{weekdayLabel(day.day_of_week).slice(0, 3)}{day.repeatOn ? ` + ${weekdayLabel(day.repeatOn).slice(0, 3)}` : ''} · </>}
                      {day.day_of_week === 'flexible' && day.repeatOn && <>{weekdayLabel(day.repeatOn).slice(0, 3)} repeat · </>}
                      {day.is_rest_day ? 'Rest' : `${day.exercises.length} exercises`}</small>
                  </button>
                ))}
              </div>

              {activeDay && (
                <ProgramDayCard
                  key={activeDay.localId || activeDay.id}
                  day={activeDay}
                  index={activeDayIndex}
                  totalDays={program.days.length}
                  exerciseLibrary={exerciseLibrary}
                  defaultRestSeconds={user.default_rest_seconds ?? 90}
                  repeatDay={repeatDay}
                  onRetryLibrary={retryLibrary}
                  onExerciseCreated={rememberExercise}
                  onChange={(nextDay) => updateDay(activeDay.localId, nextDay)}
                  onSwap={replaceExercise}
                  onMove={moveDay}
                  onRemove={removeDay}
                />
              )}

              {activeDay && <div className="day-step-navigation">
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={activeDayIndex <= 0}
                  onClick={() => setActiveDayId(program.days[activeDayIndex - 1]?.localId)}
                >
                  Previous day
                </button>
                <span>{activeDayIndex + 1} / {program.days.length}</span>
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={activeDayIndex === program.days.length - 1}
                  onClick={() => setActiveDayId(program.days[activeDayIndex + 1]?.localId)}
                >
                  Next day
                </button>
              </div>}
              {!activeDay && <p className="inline-empty">Add a workout day in Schedule.</p>}
            </div>
          )}

          {step === 4 && (
            <div className="builder-card builder-review">
              <div className="review-program-heading">
                <div>
                  <span>Program</span>
                  <h3>{program.name}</h3>
                  {program.description && <p>{program.description}</p>}
                </div>
                <strong>{scheduledDays.filter((day) => !day.is_rest_day).length} workouts</strong>
              </div>

              <div className="card-actions wrap">
                <button className="text-button" type="button" onClick={() => goBackToStep(1)}>Edit name</button>
                <button className="button button-secondary button-small" type="button" onClick={() => goBackToStep(3)}>Customize workouts</button>
              </div>

              <div className="review-days">
                {scheduledDays.map((day) => (
                  <div key={day.localId || day.id}>
                    <div>
                      <strong>{day.name}</strong>
                      <span>{weekdayLabel(day.day_of_week)}</span>
                    </div>
                    <span>{day.is_rest_day ? 'Rest' : `${day.exercises.length} exercises`}</span>
                  </div>
                ))}
              </div>

              <label className="switch-row review-active-switch">
                <span>
                  <strong>Make this my active program</strong>
                  <small>PRime will use it on Home and Workout.</small>
                </span>
                <input
                  type="checkbox"
                  checked={program.is_active}
                  onChange={(event) => setProgram((current) => ({ ...current, is_active: event.target.checked }))}
                />
              </label>
            </div>
          )}
        </section>

        <div className="builder-save-bar">
          {step > 1 ? (
            <button className="button button-secondary" type="button" onClick={previousStep}>
              <ArrowLeft size={18} /> Back
            </button>
          ) : (
            <span />
          )}

          {step < 4 ? (
            <button className="button button-primary" type="button" onClick={nextStep}>
              Continue <ArrowRight size={18} />
            </button>
          ) : (
            <button className="button button-primary" type="button" onClick={saveProgram} disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Create program'}
            </button>
          )}
        </div>
      </form>
    </main>
  )
}

export default ProgramBuilderPage
