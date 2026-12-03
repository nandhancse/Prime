import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { getApiErrors, getApiMessage } from '../api/errors.js'
import { updateProfile } from '../api/profile.js'
import { activateProgram, getPrograms } from '../api/programs.js'
import ErrorMessage from '../components/ErrorMessage.jsx'
import { useAuth } from '../context/useAuth.js'
import { displayWeight, storedWeight } from '../utils/format.js'
import { editableWeight, hasBodyWeightGoal, onboardingErrors, profileWeight, splitOptions } from '../utils/profile.js'


const steps = [
  { label: 'About you', title: 'A few basics', description: 'This helps PRime make the app feel personal and keep your progress meaningful.' },
  { label: 'Goal', title: 'What are you training for?', description: 'Pick the goal that matters most right now. You can change it later.' },
  { label: 'Training', title: 'How do you train now?', description: 'Tell PRime your current split and how often you normally train.' },
  { label: 'Program', title: 'Set up your program', description: 'Choose an existing program, build one after setup, or decide later.' },
  { label: 'Review', title: 'You’re ready', description: 'Check the essentials once. Nothing here is permanent.' },
]

const goalOptions = [
  ['muscle_gain', 'Build muscle'],
  ['strength', 'Get stronger'],
  ['fat_loss', 'Lose fat'],
  ['general_fitness', 'General fitness'],
]

function OnboardingPage() {
  const { user, updateUser } = useAuth()
  const navigate = useNavigate()
  const [step, setStep] = useState(1)
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)
  const [errors, setErrors] = useState({})
  const [programs, setPrograms] = useState(null)
  const [programError, setProgramError] = useState('')
  const [programAttempt, setProgramAttempt] = useState(0)
  const [programChoice, setProgramChoice] = useState('later')
  const [programId, setProgramId] = useState('')
  const initialUnit = user?.preferred_weight_unit || 'kg'
  const [form, setForm] = useState({
    display_name: user?.display_name || '',
    height_cm: user?.height_cm || '',
    current_weight_kg: editableWeight(user?.current_weight_kg, initialUnit),
    target_weight_kg: editableWeight(user?.target_weight_kg, initialUnit),
    training_experience: user?.training_experience || 'beginner',
    primary_fitness_goal: user?.primary_fitness_goal || 'general_fitness',
    weekly_workout_target: user?.weekly_workout_target || 3,
    current_training_split: user?.current_training_split || 'none',
    custom_training_split: user?.custom_training_split || '',
    preferred_weight_unit: initialUnit,
  })

  const selectedSplit = useMemo(
    () => splitOptions.find(([value]) => value === form.current_training_split),
    [form.current_training_split],
  )

  useEffect(() => {
    if (step === 1) return undefined
    function onNativeBack(event) {
      event.preventDefault()
      if (saving) return
      setErrors({})
      setStep((current) => Math.max(1, current - 1))
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('prime:native-back', onNativeBack)
    return () => window.removeEventListener('prime:native-back', onNativeBack)
  }, [saving, step])

  useEffect(() => {
    if (step !== 4) return undefined
    const controller = new AbortController()
    getPrograms(controller.signal).then((data) => {
      if (controller.signal.aborted) return
      setPrograms(data)
      setProgramError('')
      setProgramId((current) => current || String(data.find((item) => item.is_active)?.id || data[0]?.id || ''))
    }).catch((error) => {
      if (!controller.signal.aborted) setProgramError(getApiMessage(error, 'Your programs could not be loaded.'))
    })
    return () => controller.abort()
  }, [programAttempt, step])

  if (user?.onboarding_completed) return <Navigate to="/dashboard" replace />

  function change(event) {
    const { name, value } = event.target
    setForm((current) => {
      if (name !== 'preferred_weight_unit') return { ...current, [name]: value }
      const convert = (weight) => weight === '' ? '' : editableWeight(storedWeight(weight, current.preferred_weight_unit), value)
      return {
        ...current, [name]: value,
        current_weight_kg: convert(current.current_weight_kg),
        target_weight_kg: convert(current.target_weight_kg),
      }
    })
    setErrors((current) => ({ ...current, [name]: '', form: '' }))
  }

  function choose(name, value) {
    setForm((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({ ...current, [name]: '', form: '' }))
  }

  function validateCurrentStep() {
    const next = onboardingErrors(step, form, programChoice !== 'existing' || Boolean(programId))
    setErrors(next)
    return Object.keys(next).length === 0
  }

  function next() {
    if (!validateCurrentStep()) return
    setStep((current) => Math.min(steps.length, current + 1))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function back() {
    setErrors({})
    setStep((current) => Math.max(1, current - 1))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function finish() {
    if (pending.current || !validateCurrentStep()) return
    pending.current = true
    setSaving(true)
    setErrors({})
    try {
      if (programChoice === 'existing' && !programs?.find((item) => String(item.id) === programId)?.is_active) {
        await activateProgram(programId)
      }
      const profile = await updateProfile({
        ...form,
        display_name: form.display_name.trim(),
        height_cm: Number(form.height_cm),
        current_weight_kg: profileWeight(form.current_weight_kg, form.preferred_weight_unit),
        target_weight_kg: hasBodyWeightGoal(form.primary_fitness_goal)
          ? profileWeight(form.target_weight_kg, form.preferred_weight_unit) : null,
        weekly_workout_target: Number(form.weekly_workout_target),
        custom_training_split: form.custom_training_split.trim(),
        onboarding_completed: true,
      })
      updateUser(profile)
      navigate(programChoice === 'create' ? '/programs/new' : '/dashboard', { replace: true })
    } catch (error) {
      const parsed = getApiErrors(error, 'Setup could not be saved. Please try again.')
      setErrors(parsed)
      if (parsed.display_name || parsed.height_cm || parsed.current_weight_kg) setStep(1)
      else if (parsed.target_weight_kg || parsed.training_experience) setStep(2)
      else if (parsed.custom_training_split || parsed.weekly_workout_target) setStep(3)
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  const current = steps[step - 1]
  const unit = form.preferred_weight_unit

  return (
    <main className="onboarding-page">
      <section className="onboarding-shell">
        <header className="onboarding-brand-row">
          <div className="onboarding-brand"><span>P</span><strong>PRime</strong></div>
          <span className="onboarding-step-count">Step {step} of {steps.length}</span>
        </header>

        <div className="onboarding-progress" role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step}>
          {steps.map((item, index) => {
            const number = index + 1
            return <span className={number <= step ? 'active' : ''} key={item.label} />
          })}
        </div>

        <div className="onboarding-heading">
          <p>{current.label}</p>
          <h1>{current.title}</h1>
          <span>{current.description}</span>
        </div>

        {errors.form && <p className="status-banner error">{errors.form}</p>}

        <form onSubmit={(event) => { event.preventDefault(); if (step < steps.length) next(); else finish() }} noValidate>
        <section className="onboarding-content">
          {step === 1 && (
            <div className="onboarding-form">
              <label>
                <span>Name</span>
                <input name="display_name" maxLength={120} value={form.display_name} onChange={change} placeholder="What should we call you?" autoComplete="name" />
                {errors.display_name && <small className="field-error">{errors.display_name}</small>}
              </label>
              <div className="onboarding-two-column">
                <label>
                  <span>Height (cm)</span>
                  <input name="height_cm" type="number" inputMode="decimal" min="80" max="250" step="0.1" value={form.height_cm} onChange={change} placeholder="172" />
                  {errors.height_cm && <small className="field-error">{errors.height_cm}</small>}
                </label>
                <label>
                  <span>Weight ({unit})</span>
                  <input name="current_weight_kg" type="number" inputMode="decimal" min={displayWeight(20, unit).toFixed(2)} max={displayWeight(500, unit).toFixed(2)} step="0.01" value={form.current_weight_kg} onChange={change} />
                  {errors.current_weight_kg && <small className="field-error">{errors.current_weight_kg}</small>}
                </label>
              </div>
              <label className="onboarding-select"><span>Preferred weight unit</span>
                <select name="preferred_weight_unit" value={unit} onChange={change}>
                  <option value="kg">Kilograms (kg)</option><option value="lb">Pounds (lb)</option>
                </select>
              </label>
            </div>
          )}

          {step === 2 && (
            <div className="onboarding-choice-stack">
              <div className="onboarding-choice-grid">
                {goalOptions.map(([value, label]) => (
                  <button className={form.primary_fitness_goal === value ? 'selected' : ''} aria-pressed={form.primary_fitness_goal === value} type="button" key={value} onClick={() => choose('primary_fitness_goal', value)}>
                    <span>{label}</span>
                    {form.primary_fitness_goal === value && <Check size={18} />}
                  </button>
                ))}
              </div>
              <label className="onboarding-select">
                <span>Training experience</span>
                <select name="training_experience" value={form.training_experience} onChange={change}>
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </label>
              {hasBodyWeightGoal(form.primary_fitness_goal) && <label>
                <span>Target weight ({unit}, optional)</span>
                <input name="target_weight_kg" type="number" inputMode="decimal" step="0.01" value={form.target_weight_kg} onChange={change} />
                {errors.target_weight_kg && <small className="field-error">{errors.target_weight_kg}</small>}
              </label>}
            </div>
          )}

          {step === 3 && (
            <div className="onboarding-choice-stack">
              <div className="split-choice-list">
                {splitOptions.map(([value, label, detail]) => (
                  <button className={form.current_training_split === value ? 'selected' : ''} aria-pressed={form.current_training_split === value} type="button" key={value} onClick={() => choose('current_training_split', value)}>
                    <div><strong>{label}</strong><span>{detail}</span></div>
                    <span className="choice-check">{form.current_training_split === value ? <Check size={16} /> : ''}</span>
                  </button>
                ))}
              </div>
              {form.current_training_split === 'custom' && (
                <label>
                  <span>Your split</span>
                  <input name="custom_training_split" maxLength={120} value={form.custom_training_split} onChange={change} placeholder="e.g. Arnold split" autoFocus />
                  {errors.custom_training_split && <small className="field-error">{errors.custom_training_split}</small>}
                </label>
              )}
              <label className="onboarding-select">
                <span>Workouts per week</span>
                <select name="weekly_workout_target" value={form.weekly_workout_target} onChange={change}>
                  {Array.from({ length: 14 }, (_, index) => index + 1).map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
                {errors.weekly_workout_target && <small className="field-error">{errors.weekly_workout_target}</small>}
              </label>
            </div>
          )}

          {step === 4 && <div className="onboarding-choice-stack">
            <div className="split-choice-list">
              {[['later', 'Decide later'], ['create', 'Create a new program'], ...(programs?.length ? [['existing', 'Select an existing program']] : [])].map(([value, label]) => (
                <button className={programChoice === value ? 'selected' : ''} aria-pressed={programChoice === value} key={value} type="button" onClick={() => setProgramChoice(value)}>
                  <strong>{label}</strong><span className="choice-check">{programChoice === value && <Check size={16} />}</span>
                </button>
              ))}
            </div>
            {programs === null && !programError && <p role="status">Checking for existing programs…</p>}
            <ErrorMessage message={programError} onRetry={() => { setProgramError(''); setProgramAttempt((attempt) => attempt + 1) }} />
            {programChoice === 'existing' && <label className="onboarding-select">
              <span>Active program</span><select value={programId} onChange={(event) => setProgramId(event.target.value)}>
                {programs?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              {errors.program && <small className="field-error">{errors.program}</small>}
            </label>}
          </div>}
          {step === 5 && (
            <div className="onboarding-review">
              <div><span>Name</span><strong>{form.display_name}</strong></div>
              <div><span>Height</span><strong>{form.height_cm} cm</strong></div>
              <div><span>Current weight</span><strong>{form.current_weight_kg} {unit}</strong></div>
              {hasBodyWeightGoal(form.primary_fitness_goal) && form.target_weight_kg && <div><span>Target weight</span><strong>{form.target_weight_kg} {unit}</strong></div>}
              <div><span>Goal</span><strong>{goalOptions.find(([value]) => value === form.primary_fitness_goal)?.[1]}</strong></div>
              <div><span>Experience</span><strong>{form.training_experience[0].toUpperCase() + form.training_experience.slice(1)}</strong></div>
              <div><span>Current split</span><strong>{form.current_training_split === 'custom' ? form.custom_training_split : selectedSplit?.[1]}</strong></div>
              <div><span>Weekly target</span><strong>{form.weekly_workout_target} workouts</strong></div>
              <div><span>Program</span><strong>{programChoice === 'existing'
                ? programs?.find((item) => String(item.id) === programId)?.name
                : programChoice === 'create' ? 'Create after setup' : 'Decide later'}</strong></div>
            </div>
          )}
        </section>

        <footer className="onboarding-actions">
          {step > 1 ? <button className="button button-secondary" type="button" onClick={back} disabled={saving}><ChevronLeft size={18} /> Back</button> : <span />}
          {step < steps.length
            ? <button className="button button-primary" type="submit">Continue <ChevronRight size={18} /></button>
            : <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : programChoice === 'create' ? 'Save and build program' : 'Finish setup'}</button>}
        </footer>
        </form>
      </section>
    </main>
  )
}

export default OnboardingPage
