import { Capacitor } from '@capacitor/core'
import { ArrowLeft, Bell, ChevronRight, LogOut, Settings, Ruler, UserRound } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { getApiMessage } from '../api/errors.js'
import { updateProfile } from '../api/profile.js'
import PageHeader from '../components/PageHeader.jsx'
import ReminderSettings from '../components/ReminderSettings.jsx'
import { useAuth } from '../context/useAuth.js'


function SettingsPage() {
  const { user, updateUser, logout } = useAuth()
  const { hash, search } = useLocation()
  const android = Capacitor.getPlatform() === 'android'
  const section = hash === '#workout-reminders' ? 'reminders' : new URLSearchParams(search).get('section')
  const preferences = section === 'workout'
  const units = section === 'units'
  const account = section === 'account'
  const [form, setForm] = useState({
    default_rest_seconds: user.default_rest_seconds ?? 90,
    preferred_weight_unit: user.preferred_weight_unit || 'kg',
    compact_workout_layout: Boolean(user.compact_workout_layout),
    confirm_before_incomplete_workout: user.confirm_before_incomplete_workout ?? true,
    confirm_before_cancel_workout: user.confirm_before_cancel_workout ?? true,
  })
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  function change(event) {
    const { name, type, checked, value } = event.target
    setForm((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }))
    setMessage('')
  }

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    try {
      const { preferred_weight_unit, ...workoutPreferences } = form
      const profile = await updateProfile(units ? { preferred_weight_unit } : workoutPreferences)
      updateUser(profile)
      setMessage('Settings saved.')
    } catch (error) {
      setMessage(getApiMessage(error, 'Settings could not be saved.'))
    } finally {
      setSaving(false)
    }
  }

  if (!section) return (
    <main className="app-page narrow-page">
      <PageHeader title="Settings" />
      <nav className="prime-list" aria-label="Settings sections">
        <Link to="/settings?section=workout"><Settings size={19} aria-hidden="true" /><span>Workout preferences</span><ChevronRight size={17} aria-hidden="true" /></Link>
        {android && <Link to="/settings#workout-reminders"><Bell size={19} aria-hidden="true" /><span>Workout reminders</span><ChevronRight size={17} aria-hidden="true" /></Link>}
        <Link to="/settings?section=units"><Ruler size={19} aria-hidden="true" /><span>Units<small>{form.preferred_weight_unit === 'lb' ? 'Pounds' : 'Kilograms'}</small></span><ChevronRight size={17} aria-hidden="true" /></Link>
        <Link to="/settings?section=account"><UserRound size={19} aria-hidden="true" /><span>Account</span><ChevronRight size={17} aria-hidden="true" /></Link>
      </nav>
    </main>
  )

  return (
    <main className="app-page narrow-page">
      <header className="focus-header"><Link className="icon-button" to="/settings" aria-label="Back to settings"><ArrowLeft size={21} aria-hidden="true" /></Link><strong>Settings</strong></header>
      {section === 'reminders' && (android
        ? <ReminderSettings key={user.username} account={user.username} />
        : <p>Workout reminders are available in the Android app.</p>)}
      {(preferences || units) && <>
        <PageHeader title={preferences ? 'Workout preferences' : 'Units'} />
        {message && <p role="status" className={`status-banner ${message === 'Settings saved.' ? 'success' : 'error'}`}>{message}</p>}
        <form className="settings-form" onSubmit={submit}>
          <section>
            {units && <label><span>Weight unit</span><select name="preferred_weight_unit" value={form.preferred_weight_unit} onChange={change}><option value="kg">Kilograms (kg)</option><option value="lb">Pounds (lb)</option></select></label>}
            {preferences && <>
              <label><span>Default rest timer</span><div className="inline-control"><input name="default_rest_seconds" type="number" inputMode="numeric" min="0" max="3600" value={form.default_rest_seconds} onChange={change} /><span>sec</span></div></label>
              <label className="switch-row"><span>Compact workout view</span><input name="compact_workout_layout" type="checkbox" checked={form.compact_workout_layout} onChange={change} /></label>
              <label className="switch-row"><span>Warn about incomplete sets</span><input name="confirm_before_incomplete_workout" type="checkbox" checked={form.confirm_before_incomplete_workout} onChange={change} /></label>
              <label className="switch-row"><span>Confirm before cancel</span><input name="confirm_before_cancel_workout" type="checkbox" checked={form.confirm_before_cancel_workout} onChange={change} /></label>
            </>}
          </section>
          <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save settings'}</button>
        </form>
      </>}
      {account && <><PageHeader title="Account" description={user.username} /><button className="button button-secondary" type="button" onClick={logout}><LogOut size={18} aria-hidden="true" /> Sign out</button></>}
      {!['reminders', 'workout', 'units', 'account'].includes(section) && <p>Choose a section from Settings.</p>}
    </main>
  )
}

export default SettingsPage
