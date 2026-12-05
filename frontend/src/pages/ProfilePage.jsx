import { useState } from 'react'
import { getApiErrors } from '../api/errors.js'
import { updateProfile } from '../api/profile.js'
import PageHeader from '../components/PageHeader.jsx'
import { useAuth } from '../context/useAuth.js'
import { displayWeight, storedWeight } from '../utils/format.js'
import { editableWeight, goalOptions, hasBodyWeightGoal, profileWeight, splitOptions } from '../utils/profile.js'


function ProfilePage() {
  const { user, updateUser } = useAuth()
  const unit = user.preferred_weight_unit || 'kg'
  const [form, setForm] = useState({
    display_name: user.display_name || '',
    height_cm: user.height_cm || '',
    current_weight_kg: user.current_weight_kg == null ? '' : displayWeight(user.current_weight_kg, unit).toFixed(2),
    target_weight_kg: editableWeight(user.target_weight_kg, unit),
    primary_fitness_goal: user.primary_fitness_goal || 'general_fitness',
    training_experience: user.training_experience || 'beginner',
    weekly_workout_target: user.weekly_workout_target || 3,
    current_training_split: user.current_training_split || 'none',
    custom_training_split: user.custom_training_split || '',
  })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [editing, setEditing] = useState(false)

  function change(event) {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({ ...current, [name]: '', form: '' }))
    setSaved(false)
  }

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setErrors({})
    try {
      const profile = await updateProfile({
        ...form,
        height_cm: form.height_cm || null,
        current_weight_kg: form.current_weight_kg === '' ? null : storedWeight(form.current_weight_kg, unit).toFixed(2),
        target_weight_kg: profileWeight(form.target_weight_kg, unit),
      })
      updateUser(profile)
      setSaved(true)
      setEditing(false)
    } catch (error) {
      setErrors(getApiErrors(error, 'Profile could not be saved.'))
    } finally {
      setSaving(false)
    }
  }

  if (!editing) return (
    <main className="app-page narrow-page">
      <PageHeader title="Your profile" description={user.display_name || user.username} />
      {saved && <p className="status-banner success" role="status">Profile saved.</p>}
      <dl className="profile-values">
        <div><dt>Goal</dt><dd>{goalOptions.find(([value]) => value === form.primary_fitness_goal)?.[1]}</dd></div>
        <div><dt>Experience</dt><dd>{form.training_experience[0].toUpperCase() + form.training_experience.slice(1)}</dd></div>
        <div><dt>Height</dt><dd>{form.height_cm ? `${form.height_cm} cm` : '—'}</dd></div>
        <div><dt>Weight</dt><dd>{form.current_weight_kg ? `${Number(form.current_weight_kg)} ${unit}` : '—'}</dd></div>
        <div><dt>Training target</dt><dd>{form.weekly_workout_target} workouts a week</dd></div>
      </dl>
      <button type="button" className="button button-primary" onClick={() => { setSaved(false); setEditing(true) }}>Edit profile</button>
    </main>
  )

  return (
    <main className="app-page narrow-page">
      <PageHeader title="Edit profile" />
      {saved && <p className="status-banner success">Profile saved.</p>}
      {errors.form && <p className="status-banner error">{errors.form}</p>}
      <form className="simple-form" onSubmit={submit}>
        <label><span>Username</span><input value={user.username} disabled /></label>
        <label><span>Display name</span><input name="display_name" maxLength={120} value={form.display_name} onChange={change} />{errors.display_name && <small className="field-error">{errors.display_name}</small>}</label>
        <div className="form-grid-two">
          <label><span>Height (cm)</span><input name="height_cm" type="number" min="80" max="250" step="0.01" value={form.height_cm} onChange={change} />{errors.height_cm && <small className="field-error">{errors.height_cm}</small>}</label>
          <label><span>Weight ({unit})</span><input name="current_weight_kg" type="number" min={displayWeight(20, unit).toFixed(2)} max={displayWeight(500, unit).toFixed(2)} step="0.01" value={form.current_weight_kg} onChange={change} />{errors.current_weight_kg && <small className="field-error">{errors.current_weight_kg}</small>}</label>
        </div>
        <label><span>Goal</span><select name="primary_fitness_goal" value={form.primary_fitness_goal} onChange={change}><option value="muscle_gain">Muscle gain</option><option value="strength">Strength</option><option value="fat_loss">Fat loss</option><option value="general_fitness">General fitness</option></select></label>
        {hasBodyWeightGoal(form.primary_fitness_goal) && <label>
          <span>Target weight ({unit}, optional)</span>
          <input name="target_weight_kg" type="number" inputMode="decimal" min={displayWeight(20, unit).toFixed(2)} max={displayWeight(500, unit).toFixed(2)} step="0.01" value={form.target_weight_kg} onChange={change} />
          {errors.target_weight_kg && <small className="field-error">{errors.target_weight_kg}</small>}
        </label>}
        <label><span>Experience</span><select name="training_experience" value={form.training_experience} onChange={change}><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label>
        <label>
          <span>Current split</span>
          <select name="current_training_split" value={form.current_training_split} onChange={change}>
            {splitOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </label>
        {form.current_training_split === 'custom' && <label>
          <span>Custom split</span>
          <input name="custom_training_split" maxLength={120} value={form.custom_training_split} onChange={change} />
          {errors.custom_training_split && <small className="field-error">{errors.custom_training_split}</small>}
        </label>}
        <label><span>Weekly target</span><input name="weekly_workout_target" type="number" min="1" max="14" value={form.weekly_workout_target} onChange={change} />{errors.weekly_workout_target && <small className="field-error">{errors.weekly_workout_target}</small>}</label>
        <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save profile'}</button>
      </form>
    </main>
  )
}

export default ProfilePage
