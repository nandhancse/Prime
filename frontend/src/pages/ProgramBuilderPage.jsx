import { ArrowLeft, ArrowRight, ChevronRight, Plus, Repeat2 } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getExercises } from '../api/exercises.js'
import { getApiMessage } from '../api/errors.js'
import { createProgram, getProgram, updateProgram } from '../api/programs.js'
import ErrorMessage from '../components/ErrorMessage.jsx'
import LoadingSpinner from '../components/LoadingSpinner.jsx'
import ProgramDayCard from '../components/ProgramDayCard.jsx'
import { useAuth } from '../context/useAuth.js'
import { changeOrderedItems, compactRepeatDays, expandRepeatDays, repeatOptions, repeatThreeWorkouts, selectedDay, setRepeatDay } from '../utils/programBuilder.js'
import { presetProgram, presets, swapExercise, weekdays } from '../utils/presets.js'


const initialProgram = {
  name: '',
  description: '',
  is_active: false,
  days: [],
}

const weekdayLabel = (day) => day[0].toUpperCase() + day.slice(1)
const exerciseCountLabel = (day) => `${day.exercises.length} exercise${day.exercises.length === 1 ? '' : 's'}`

const stepTitles = {
  1: 'Choose a starting point',
  2: 'Choose your days',
  3: 'Edit workout',
  4: 'Ready to train',
}

function normalizeProgram(program) {
  const days = program.days.map((day) => ({
    ...day,
    localId: crypto.randomUUID(),
    exercises: day.exercises.map((item) => ({
      ...item,
      localId: crypto.randomUUID(),
      exercise_id: item.exercise.id,
    })),
  }))
  return { ...program, days: compactRepeatDays(days) }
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
  const [step, setStep] = useState(editing ? 4 : 1)
  const [presetKey, setPresetKey] = useState(presets[0].key)
  const [loadedPreset, setLoadedPreset] = useState(null)
  const [scheduleDayId, setScheduleDayId] = useState(null)
  const [editorOrigin, setEditorOrigin] = useState(2)
  const previous = step === 3 ? editorOrigin : step === 4 ? (editing ? null : 2) : step === 2 ? (editing ? 4 : 1) : null
  const [activeDayId, setActiveDayId] = useState(null)
  const [picker, setPicker] = useState(null)
  const activeDay = selectedDay(program.days, activeDayId)
  const activeDayIndex = program.days.indexOf(activeDay)
  const navigate = useNavigate()
  const scheduledDays = expandRepeatDays(program.days)
  const workoutCount = program.days.filter((day) => !day.is_rest_day).length
  const repeatedWeek = step === 2 && repeatThreeWorkouts(program.days)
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

  const onNativeBack = useEffectEvent((event) => {
    if (event.defaultPrevented || (previous === null && !saving)) return
    event.preventDefault()
    goBack()
  })

  useEffect(() => {
    const onBack = (event) => onNativeBack(event)
    window.addEventListener('prime:native-back', onBack)
    return () => window.removeEventListener('prime:native-back', onBack)
  }, [])

  function retryLibrary() {
    setExerciseLibrary({ exercises: [], loading: true, error: '' })
    setLibraryAttempt((attempt) => attempt + 1)
  }

  function showStep(next) {
    setError('')
    setPicker(null)
    setStep(next)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  function goBack() {
    if (saving) return
    if (picker) setPicker(null)
    else if (previous !== null) showStep(previous)
  }

  function choosePreset() {
    if (loadedPreset === presetKey) {
      showStep(2)
      return
    }
    try {
      const preset = presets.find((item) => item.key === presetKey)
      const draft = presetProgram(preset, exerciseLibrary.exercises, user.default_rest_seconds ?? 90)
      setProgram(draft)
      setLoadedPreset(presetKey)
      setActiveDayId(draft.days[0].localId)
      setScheduleDayId(null)
      showStep(2)
    } catch (failure) {
      setError(failure.message)
    }
  }

  function startFromScratch() {
    if (loadedPreset !== 'custom') {
      setProgram(initialProgram)
      setLoadedPreset('custom')
      addDay()
    }
    showStep(2)
  }

  function openWorkout(day, origin) {
    setActiveDayId(day.localId)
    setEditorOrigin(origin)
    showStep(3)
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
    const localId = crypto.randomUUID()
    setScheduleDayId(localId)
    setProgram((current) => ({
      ...current,
      days: [
        ...current.days,
        {
          localId,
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

  function removeDay(id) {
    setProgram((current) => ({
      ...current,
      days: changeOrderedItems(current.days, id, 0),
    }))
  }

  function moveDay(id, direction) {
    setProgram((current) => ({ ...current, days: changeOrderedItems(current.days, id, direction) }))
  }

  function validateProgram(requireName = true) {
    if (requireName && !program.name.trim()) return 'Program name is required.'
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
        repeat_from_weekday: day.repeat_from_weekday,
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

  function reviewSchedule() {
    const unnamed = program.days.find((day) => !day.name.trim())
    if (unnamed || !program.days.length) {
      setScheduleDayId(unnamed?.localId ?? null)
      setError('Add and name at least one day before continuing.')
      return
    }
    const missing = program.days.find((day) => !day.is_rest_day && !day.exercises.length)
    if (missing) {
      openWorkout(missing, 2)
      return
    }
    const message = validateProgram(false)
    if (message) setError(message)
    else showStep(4)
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
      <header className="focus-header">
        {previous === null
          ? <Link className="icon-button" to={editing ? `/programs/${programId}` : '/programs'} aria-label="Back to programs"><ArrowLeft size={21} aria-hidden="true" /></Link>
          : <button type="button" className="icon-button" onClick={goBack} aria-label="Back" disabled={saving}><ArrowLeft size={21} aria-hidden="true" /></button>}
        <strong>{picker ? 'Exercise library' : step === 3 ? 'Edit workout' : editing ? 'Edit program' : 'Guided setup'}</strong>
      </header>

      <ErrorMessage message={error} />

      <form className="program-builder" onSubmit={(event) => event.preventDefault()} noValidate>
        <section className="builder-stage" aria-labelledby="builder-stage-title">
          <header className="builder-stage-header">
            {step !== 3 && !editing && <span>Step {step === 4 ? 3 : step} of 3</span>}
            <h1 id="builder-stage-title">{step === 3 ? activeDay?.name || stepTitles[step] : stepTitles[step]}</h1>
            {step === 1 && <p>Pick a routine with exercises and targets ready to use.</p>}
            {step === 3 && activeDay?.repeatOn && <p>Changes apply to {weekdayLabel(activeDay.day_of_week)} and {weekdayLabel(activeDay.repeatOn)}.</p>}
          </header>

          {step === 1 && <div className="preset-picker">
            <fieldset className="prime-choice-list">
              <legend className="visually-hidden">Program presets</legend>
              {presets.map((preset) => <label key={preset.key}>
                <input type="radio" name="preset" value={preset.key} checked={preset.key === presetKey} onChange={() => setPresetKey(preset.key)} />
                <span><strong>{preset.name}</strong><small>{preset.description}</small></span>
              </label>)}
            </fieldset>
            <ErrorMessage message={exerciseLibrary.error} onRetry={retryLibrary} />
            <button className="button button-secondary" type="button" onClick={startFromScratch}>Start from scratch</button>
          </div>}

          {step === 2 && (
            <div className="builder-card">
              <div className="builder-section-heading">
                <div>
                  <h3>Your week</h3>
                  <p>{scheduledDays.length > program.days.length
                    ? `${scheduledDays.length} days planned · ${workoutCount} workout${workoutCount === 1 ? '' : 's'} to edit`
                    : program.days.length ? `${program.days.length} day${program.days.length === 1 ? '' : 's'} added` : 'Nothing added yet'}</p>
                </div>
                <button className="button button-secondary button-small" type="button" onClick={addDay}>
                  <Plus size={17} /> Add day
                </button>
              </div>

              {repeatedWeek && <div className="repeat-week-option">
                <button type="button" className="button button-secondary repeat-week-button" onClick={() => {
                  setProgram((current) => ({ ...current, days: repeatedWeek }))
                  setScheduleDayId(null)
                }}>
                  <Repeat2 size={17} aria-hidden="true" /> Repeat 3 workouts across 6 days
                </button>
                <p>Monday + Thursday, Tuesday + Friday, Wednesday + Saturday.</p>
              </div>}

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
                    <button type="button" className="schedule-row" aria-expanded={scheduleDayId === day.localId}
                      onClick={() => setScheduleDayId(scheduleDayId === day.localId ? null : day.localId)}>
                      <span><strong>{day.name || 'Untitled day'}</strong><small>{weekdayLabel(day.day_of_week)}{day.repeatOn ? ` + ${weekdayLabel(day.repeatOn)}` : ''} · {day.is_rest_day ? 'Rest' : exerciseCountLabel(day)}</small></span>
                      <ChevronRight size={18} aria-hidden="true" />
                    </button>
                    <div className="schedule-fields" hidden={scheduleDayId !== day.localId}>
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
                        onChange={(event) => updateDay(day.localId, { ...day, day_of_week: event.target.value })}
                      >
                        {['flexible', ...weekdays].map((value) => (
                          <option key={value} value={value} disabled={value === day.repeatOn || (day.repeatOn && value === 'flexible')
                            || program.days.some((other) => other !== day && (other.repeatOn === value
                              || (other.day_of_week === value && (day.repeatOn || other.repeatOn))))}>{weekdayLabel(value)}</option>
                        ))}
                      </select>
                    </label>
                    {!day.is_rest_day && <label>
                      <span>Repeat this workout on</span>
                      <select aria-label="Repeat this workout on" value={day.repeatOn || ''} disabled={day.day_of_week === 'flexible'}
                        onChange={(event) => {
                          const weekday = event.target.value
                          setProgram((current) => ({ ...current, days: setRepeatDay(current.days, day, weekday) }))
                        }}>
                        <option value="">{day.repeatOn ? 'Remove repeat day' : 'No repeat day'}</option>
                        {repeatOptions(program.days, day).map((value) => <option key={value} value={value}>{weekdayLabel(value)}</option>)}
                      </select>
                      {day.day_of_week === 'flexible' && <small>Choose a weekday to add a repeat.</small>}
                      {day.repeatOn && <small>Edits to this workout apply on both days.</small>}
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
                    {!day.is_rest_day && <button type="button" className="button button-secondary" onClick={() => openWorkout(day, 2)}>
                      {day.exercises.length ? 'Edit exercises' : 'Add exercises'}
                    </button>}
                    <div className="reorder-actions">
                      <button type="button" disabled={index === 0} onClick={() => moveDay(day.localId, -1)}>Move up</button>
                      <button type="button" disabled={index === program.days.length - 1} onClick={() => moveDay(day.localId, 1)}>Move down</button>
                      <button className="danger" type="button" onClick={() => removeDay(day.localId)}>{day.repeatOn ? 'Remove both days' : 'Remove'}</button>
                    </div>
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
                    onClick={() => { setActiveDayId(day.localId); setPicker(null) }}
                  >
                    <span>{day.name || `Day ${index + 1}`}</span>
                    <small>{day.day_of_week !== 'flexible' && <>{weekdayLabel(day.day_of_week).slice(0, 3)}{day.repeatOn ? ` + ${weekdayLabel(day.repeatOn).slice(0, 3)}` : ''} · </>}
                      {day.day_of_week === 'flexible' && day.repeatOn && <>{weekdayLabel(day.repeatOn).slice(0, 3)} repeat · </>}
                      {day.is_rest_day ? 'Rest' : exerciseCountLabel(day)}</small>
                  </button>
                ))}
              </div>

              {activeDay && (
                <ProgramDayCard
                  key={activeDay.localId || activeDay.id}
                  day={activeDay}
                  index={activeDayIndex}
                  exerciseLibrary={exerciseLibrary}
                  defaultRestSeconds={user.default_rest_seconds ?? 90}
                  repeatDay={repeatDay}
                  picker={picker}
                  setPicker={setPicker}
                  onRetryLibrary={retryLibrary}
                  onExerciseCreated={rememberExercise}
                  onChange={(nextDay) => updateDay(activeDay.localId, nextDay)}
                  onSwap={replaceExercise}
                />
              )}

              {!activeDay && <p className="inline-empty">Add a workout day in Schedule.</p>}
            </div>
          )}

          {step === 4 && (
            <div className="builder-card builder-review">
              <label><span>Program name</span>
                <input value={program.name} onChange={(event) => setProgram((current) => ({ ...current, name: event.target.value }))} placeholder="My weekly split" />
              </label>
              <details className="prime-disclosure"><summary>Description <small>Optional</small></summary>
                <label><span className="visually-hidden">Description</span><textarea rows="3" value={program.description}
                  onChange={(event) => setProgram((current) => ({ ...current, description: event.target.value }))} /></label>
              </details>
              <button type="button" className="button button-secondary" onClick={() => showStep(2)}>Edit schedule</button>
              <div className="prime-list">
                {program.days.map((day) => (
                  <button type="button" key={day.localId} onClick={() => day.is_rest_day ? showStep(2) : openWorkout(day, 4)}>
                    <span>{day.name}<small>{weekdayLabel(day.day_of_week)}{day.repeatOn ? ` + ${weekdayLabel(day.repeatOn)}` : ''}</small></span>
                    <small>{day.is_rest_day ? 'Rest' : exerciseCountLabel(day)}</small>
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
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
          {step === 1 && <button className="button button-primary" type="button" onClick={choosePreset}
            disabled={exerciseLibrary.loading || Boolean(exerciseLibrary.error)}>Continue <ArrowRight size={18} aria-hidden="true" /></button>}
          {step === 2 && <button className="button button-primary" type="button" onClick={reviewSchedule}>Continue <ArrowRight size={18} aria-hidden="true" /></button>}
          {step === 3 && !picker && <button className="button button-primary" type="button" onClick={() => showStep(editorOrigin)}>Save workout</button>}
          {step === 4 && <button className="button button-primary" type="button" onClick={saveProgram} disabled={saving}>
            {saving ? 'Saving...' : editing ? 'Save changes' : 'Save program'}
          </button>}
        </div>
      </form>
    </main>
  )
}

export default ProgramBuilderPage
