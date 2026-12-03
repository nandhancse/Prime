import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { useEffect, useRef, useState } from 'react'
import { getApiMessage } from '../api/errors.js'
import { getWorkoutCalendar } from '../api/progress.js'
import { weekdays } from '../utils/presets.js'
import { readReminderSettings, validTime, writeReminderSettings } from '../utils/reminderSettings.js'
import { syncWorkoutReminders } from '../utils/workoutReminders.js'
import ErrorMessage from './ErrorMessage.jsx'

function ReminderSettings({ account }) {
  const android = Capacitor.getPlatform() === 'android'
  const [form, setForm] = useState(() => readReminderSettings(account))
  const [schedule, setSchedule] = useState([])
  const [permission, setPermission] = useState('')
  const [exact, setExact] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)

  useEffect(() => {
    if (!android) return undefined
    const request = new AbortController()
    getWorkoutCalendar(undefined, request.signal).then((result) => { if (!request.signal.aborted) setSchedule(result.schedule) })
      .catch((failure) => { if (!request.signal.aborted) setError(getApiMessage(failure, 'Workout days could not be loaded.')) })
    LocalNotifications.checkPermissions().then(({ display }) => setPermission(display)).catch(() => {})
    function checkExact() {
      LocalNotifications.checkExactNotificationSetting().then(({ exact_alarm }) => {
        if (!request.signal.aborted) setExact(exact_alarm)
      }).catch(() => {})
    }
    checkExact()
    document.addEventListener('visibilitychange', checkExact)
    return () => {
      request.abort()
      document.removeEventListener('visibilitychange', checkExact)
    }
  }, [android])

  async function save(event) {
    event.preventDefault()
    if (pending.current) return
    pending.current = true
    setSaving(true)
    setError('')
    setStatus('')
    try {
      if (form.enabled && !validTime(form.time)) throw new Error('Choose a reminder time.')
      if (form.enabled) {
        let { display } = await LocalNotifications.checkPermissions()
        if (display !== 'granted') ({ display } = await LocalNotifications.requestPermissions())
        setPermission(display)
        if (display !== 'granted') {
          setError('Allow PRime notifications in Android settings to receive workout reminders.')
          return
        }
      }
      writeReminderSettings(account, form)
      await syncWorkoutReminders(account)
      setStatus(form.enabled ? trainingDays.length ? 'Workout reminders saved.' : 'Reminder time saved. Add scheduled workout days to receive reminders.' : 'Workout reminders turned off.')
    } catch (failure) {
      setError(getApiMessage(failure, 'Workout reminders could not be scheduled.'))
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  if (!android) return null
  const trainingDays = weekdays.filter((name) => schedule.some((day) => !day.rest && day.weekday === name))

  return <form className="settings-form reminder-settings" onSubmit={save}>
    <section>
      <h2>Workout reminders</h2>
      <label className="switch-row"><span>Remind me on workout days</span><input type="checkbox" checked={form.enabled}
        onChange={(event) => { setForm({ ...form, enabled: event.target.checked }); setStatus('') }} /></label>
      {form.enabled && <>
        <label><span>Default time</span><input type="time" required value={form.time}
          onChange={(event) => setForm({ ...form, time: event.target.value })} /></label>
        {trainingDays.length > 0 && <details>
          <summary>Different times by day</summary>
          {trainingDays.map((day) => <div className="reminder-day" key={day}>
            <label><span>{day[0].toUpperCase() + day.slice(1)}</span><input type="time" value={form.overrides[day] || ''}
              onChange={(event) => setForm({ ...form, overrides: { ...form.overrides, [day]: event.target.value } })} /></label>
            <button className="text-button" type="button" onClick={() => setForm({ ...form, overrides: { ...form.overrides, [day]: '' } })}>
              Use default
            </button>
          </div>)}
        </details>}
        {!trainingDays.length && <p>Set weekday names in your active program’s schedule to receive reminders.</p>}
        <p>Times follow this phone. Android may deliver them later depending on its alarm settings.</p>
        {exact === 'denied' && <button type="button" className="text-button" onClick={async () => {
          try {
            const setting = await LocalNotifications.changeExactNotificationSetting()
            setExact(setting.exact_alarm)
          } catch {
            setError('Open Android settings to allow exact alarms for PRime.')
          }
        }}>Allow exact timing in Android settings</button>}
        {permission === 'denied' && <p className="status-banner">Notifications are blocked in Android settings.</p>}
      </>}
      <ErrorMessage message={error} />
      {status && <p className="status-banner success" role="status">{status}</p>}
      <button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Saving...' : 'Save reminders'}</button>
    </section>
  </form>
}

export default ReminderSettings
