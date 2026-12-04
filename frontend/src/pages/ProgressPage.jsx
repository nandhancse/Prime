import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getApiErrors, getApiMessage } from '../api/errors.js'
import { createMeasurement, deleteMeasurement, getBodyProgress, getMeasurements, updateMeasurement } from '../api/progress.js'
import ConfirmModal from '../components/ConfirmModal.jsx'
import EmptyState from '../components/EmptyState.jsx'
import ErrorMessage from '../components/ErrorMessage.jsx'
import LoadingSpinner from '../components/LoadingSpinner.jsx'
import PageHeader from '../components/PageHeader.jsx'
import ProgressChart from '../components/ProgressChart.jsx'
import TrainingProgressPanel from '../components/TrainingProgressPanel.jsx'
import WorkoutCalendar from '../components/WorkoutCalendar.jsx'
import { useAuth } from '../context/useAuth.js'
import { displayWeight, formatWeight, localDateValue, storedWeight } from '../utils/format.js'
import { chartPoints, shortProgressDate } from '../utils/progress.js'
import { useDialogFocus } from '../utils/useDialogFocus.js'

const measurementFields = [
  ['body_fat_percentage', 'Body fat (%)'], ['chest_cm', 'Chest (cm)'],
  ['waist_cm', 'Waist (cm)'], ['hips_cm', 'Hips (cm)'],
  ['left_arm_cm', 'Left arm (cm)'], ['right_arm_cm', 'Right arm (cm)'],
  ['left_thigh_cm', 'Left thigh (cm)'], ['right_thigh_cm', 'Right thigh (cm)'],
]
const blankMeasurement = {
  date: '', body_weight_kg: '', notes: '', ...Object.fromEntries(measurementFields.map(([name]) => [name, ''])),
}
const tabs = [['training', 'Training', Activity], ['calendar', 'Calendar', CalendarDays], ['body', 'Body weight', Scale], ['measurements', 'Entries', List]]
const goalDescriptions = {
  muscle_gain: 'Follow your body-weight trend alongside your training and body measurements. The scale measures total body weight.',
  fat_loss: 'Follow your body-weight trend alongside body-fat or waist measurements if you track them.',
  strength: 'Use the Training tab to see working weights, repetitions, and strength records.',
  general_fitness: 'Your weekly workout count and streak on Home show how consistently you train.',
}

function BodySummary({ body, unit }) {
  const weight = (value) => value == null ? '—' : formatWeight(value, unit)
  const change = body.change_kg == null ? '—' : (body.change_kg > 0 ? '+' : '') + weight(body.change_kg)
  return (
    <section className="progress-panel">
      <h2>Body-weight goal</h2>
      <div className="progress-summary body-summary">
        <div><span>Starting weight</span><strong>{weight(body.starting_kg)}</strong></div>
        <div><span>Latest weight</span><strong>{weight(body.latest_kg)}</strong></div>
        <div><span>Change from start</span><strong>{change}</strong></div>
        {body.target_kg != null && <div><span>Target weight</span><strong>{weight(body.target_kg)}</strong></div>}
      </div>
      {body.target_percentage != null && <div className="body-target">
        <label><span>Toward your target</span><strong>{body.target_percentage}%</strong>
          <progress max={100} value={body.target_percentage} />
        </label>
      </div>}
      <p className="progress-note">{goalDescriptions[body.goal]}</p>
    </section>
  )
}

function ProgressPage() {
  const { user } = useAuth()
  const unit = user.preferred_weight_unit || 'kg'
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedTab = searchParams.get('view')
  const tab = tabs.some(([value]) => value === selectedTab) ? selectedTab : 'training'
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [form, setForm] = useState(blankMeasurement)
  const [editing, setEditing] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [saving, setSaving] = useState(false)
  const [formErrors, setFormErrors] = useState({})
  const [deleteError, setDeleteError] = useState('')
  const pending = useRef(false)
  const dialog = useRef(null)
  const body = result?.attempt === attempt ? result : null
  useDialogFocus(formOpen, dialog)

  useEffect(() => {
    if (tab === 'training' || tab === 'calendar') return undefined
    const controller = new AbortController()
    Promise.all([getMeasurements({}, controller.signal), getBodyProgress(controller.signal)]).then(([measurements, summary]) => {
      if (!controller.signal.aborted) setResult({ attempt, measurements, summary })
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ attempt, error: getApiMessage(error, 'Body progress could not be loaded.') })
    })
    return () => controller.abort()
  }, [attempt, tab])

  useEffect(() => {
    if (!formOpen) return undefined
    function close(event) {
      if (event.type === 'keydown' && event.key !== 'Escape') return
      event.preventDefault()
      if (!pending.current) setFormOpen(false)
    }
    window.addEventListener('prime:native-back', close)
    window.addEventListener('keydown', close)
    return () => {
      window.removeEventListener('prime:native-back', close)
      window.removeEventListener('keydown', close)
    }
  }, [formOpen])

  function openMeasurement(item = null) {
    setEditing(item)
    setForm(item ? {
      ...Object.fromEntries(Object.keys(blankMeasurement).map((key) => [key, item[key] ?? ''])),
      body_weight_kg: displayWeight(item.body_weight_kg, unit).toFixed(2),
    } : { ...blankMeasurement, date: localDateValue() })
    setFormErrors({})
    setFormOpen(true)
  }

  function change(event) {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
    setFormErrors((current) => ({ ...current, [name]: '', form: '' }))
  }

  async function save(event) {
    event.preventDefault()
    if (pending.current) return
    pending.current = true
    setSaving(true)
    setFormErrors({})
    const payload = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value === '' ? null : value]))
    payload.notes ||= ''
    if (payload.body_weight_kg !== null) payload.body_weight_kg = storedWeight(payload.body_weight_kg, unit).toFixed(2)
    try {
      if (editing) await updateMeasurement(editing.id, payload)
      else await createMeasurement(payload)
      setFormOpen(false)
      setAttempt((value) => value + 1)
      setSearchParams({ view: 'body' })
    } catch (error) {
      setFormErrors(getApiErrors(error, 'Measurement could not be saved.'))
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  async function remove() {
    if (!deleteTarget || pending.current) return
    pending.current = true
    setSaving(true)
    setDeleteError('')
    try {
      await deleteMeasurement(deleteTarget.id)
      setDeleteTarget(null)
      setAttempt((value) => value + 1)
    } catch (error) {
      setDeleteError(getApiMessage(error, 'Measurement could not be deleted.'))
      setDeleteTarget(null)
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  const weightData = chartPoints([...(body?.measurements || [])].reverse(), 'body_weight_kg', unit)

  return (
    <main className="app-page progress-page">
      <PageHeader title="Progress" actions={tab !== 'calendar' && <button className="button button-primary button-small" type="button" onClick={() => openMeasurement()}>Add measurement</button>} />
      <div className="progress-tabs" role="group" aria-label="Progress section">
        {tabs.map(([value, label, Icon]) => <button className={`button button-small ${tab === value ? 'button-primary' : 'button-secondary'}`} type="button" aria-pressed={tab === value} key={value}
          onClick={() => setSearchParams(value === 'training' ? {} : { view: value })}><Icon size={16} aria-hidden="true" /> {label}</button>)}
      </div>
      {tab === 'training' ? <TrainingProgressPanel unit={unit} /> : tab === 'calendar' ? <WorkoutCalendar /> : <>
        {!body && <LoadingSpinner label="Loading body progress..." />}
        <ErrorMessage message={body?.error} onRetry={() => setAttempt((value) => value + 1)} />
      </>}
      {tab === 'body' && body?.summary && <div className="training-progress">
        <BodySummary body={body.summary} unit={unit} />
        <ProgressChart title={'Body-weight history (' + unit + ')'} unit={unit} data={weightData} emptyMessage="Add a measurement to start your body-weight history." />
      </div>}
      {tab === 'measurements' && body?.measurements && <section className="measurement-list">
        <ErrorMessage message={deleteError} />
        {body.measurements.length === 0 ? <EmptyState title="No measurements yet." message="Add your first entry." /> : body.measurements.map((item) => (
          <article key={item.id}>
            <div><strong>{shortProgressDate(item.date)}</strong><span>{formatWeight(item.body_weight_kg, unit)}{item.body_fat_percentage ? ' · ' + item.body_fat_percentage + '% body fat' : ''}</span></div>
            <div><button className="text-button" type="button" onClick={() => openMeasurement(item)}>Edit</button>
              <button className="text-button danger" type="button" onClick={() => setDeleteTarget(item)}>Delete</button></div>
          </article>
        ))}
      </section>}
      {formOpen && <div className="modal-backdrop" role="presentation" onMouseDown={() => !saving && setFormOpen(false)}>
        <section className="form-modal compact-modal" ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="measurement-title" onMouseDown={(event) => event.stopPropagation()}>
          <h2 id="measurement-title">{editing ? 'Edit measurement' : 'Add measurement'}</h2>
          {formErrors.form && <p className="status-banner error" role="alert">{formErrors.form}</p>}
          <form className="simple-form" onSubmit={save}>
            <div className="form-grid-two">
              <label><span>Date</span><input name="date" type="date" required max={localDateValue()} value={form.date} onChange={change} />
                {formErrors.date && <small className="field-error">{formErrors.date}</small>}</label>
              <label><span>Weight ({unit})</span>
                <input name="body_weight_kg" type="number" inputMode="decimal" min={displayWeight(20, unit).toFixed(2)}
                  max={displayWeight(500, unit).toFixed(2)} step="0.01" required value={form.body_weight_kg} onChange={change} />
                {formErrors.body_weight_kg && <small className="field-error">{formErrors.body_weight_kg}</small>}</label>
            </div>
            <details><summary>More measurements</summary><div className="measurement-fields">
              {measurementFields.map(([name, label]) => <label key={name}><span>{label}</span>
                <input name={name} type="number" inputMode="decimal" min="0" step="0.01" value={form[name]} onChange={change} />
                {formErrors[name] && <small className="field-error">{formErrors[name]}</small>}
              </label>)}
            </div></details>
            <label><span>Notes</span><textarea name="notes" rows="3" value={form.notes} onChange={change} /></label>
            <div className="modal-actions"><button className="button button-secondary" type="button" disabled={saving} onClick={() => setFormOpen(false)}>Cancel</button>
              <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button></div>
          </form>
        </section>
      </div>}
      <ConfirmModal open={Boolean(deleteTarget)} title="Delete measurement?" message="This entry will be removed." confirmLabel="Delete" danger busy={saving} onCancel={() => setDeleteTarget(null)} onConfirm={remove} />
    </main>
  )
}

export default ProgressPage
import { Activity, CalendarDays, List, Scale } from 'lucide-react'
