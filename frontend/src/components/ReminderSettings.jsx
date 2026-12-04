import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { Bell, ChevronDown, Clock } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { getApiMessage } from '../api/errors.js'
import { getWorkoutCalendar } from '../api/progress.js'
import { weekdays } from '../utils/presets.js'
import { readReminderSettings, validTime, writeReminderSettings } from '../utils/reminderSettings.js'
import { syncWorkoutReminders } from '../utils/workoutReminders.js'
import ErrorMessage from './ErrorMessage.jsx'

function ReminderSettings({ account, focusSettings }) {
  const android = Capacitor.getPlatform() === 'android'
  const [form, setForm] = useState(() => readReminderSettings(account))
  const [schedule, setSchedule] = useState([])
  const [permission, setPermission] = useState('')
  const [exact, setExact] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [scheduleError, setScheduleError] = useState('')
  const pending = useRef(false)
  const heading = useRef(null)

  useEffect(() => {
    if (android && focusSettings) {
      heading.current?.focus({ preventScroll: true })
      heading.current?.scrollIntoView({ block: 'start' })
    }
  }, [android, focusSettings])

  useEffect(() => {
    if (!android) return undefined
    const request = new AbortController()
    getWorkoutCalendar(undefined, request.signal).then((result) => {
      if (!request.signal.aborted) {
        setSchedule(result.schedule)
        setScheduleError('')
      }
    }).catch((failure) => { if (!request.signal.aborted) setScheduleError(getApiMessage(failure, 'Workout days could not be loaded.')) })
    function checkPermissions() {
      if (document.hidden) return
      LocalNotifications.checkPermissions().then(({ display }) => { if (!request.signal.aborted) setPermission(display) }).catch(() => {})
      LocalNotifications.checkExactNotificationSetting().then(({ exact_alarm }) => { if (!request.signal.aborted) setExact(exact_alarm) }).catch(() => {})
    }
    checkPermissions()
    document.addEventListener('visibilitychange', checkPermissions)
    return () => {
      request.abort()
      document.removeEventListener('visibilitychange', checkPermissions)
    }
  }, [android, loadAttempt])

  async function save(event) {
    event.preventDefault()
    if (pending.current) return
    if (form.enabled && !validTime(form.time)) {
      setError('Choose a reminder time.')
      return
    }
    pending.current = true
    setSaving(true)
    setError('')
    setStatus('')
    try {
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
      const syncedDays = await syncWorkoutReminders(account)
      if (form.enabled) {
        setSchedule(syncedDays)
        setScheduleError('')
        setStatus(syncedDays.some((day) => !day.rest) ? 'Workout reminders saved.' : 'Reminder time saved. Add scheduled workout days to receive reminders.')
      } else setStatus('Workout reminders turned off.')
    } catch (failure) {
      setError(failure.isAxiosError
        ? getApiMessage(failure, 'Workout reminders could not be scheduled.')
        : 'Android could not update your scheduled reminders. Try again.')
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  if (!android) return null
  const trainingDays = weekdays.filter((name) => schedule.some((day) => !day.rest && day.weekday === name))

  return <form className="settings-form reminder-settings" id="workout-reminders" onSubmit={save}>
    <section>
      <h2 className="reminder-heading" ref={heading} tabIndex={-1}><Bell size={19} aria-hidden="true" /> Workout reminders</h2>
      <label className="switch-row"><span>Remind me on workout days</span><input type="checkbox" checked={form.enabled}
        onChange={(event) => { setForm({ ...form, enabled: event.target.checked }); setStatus('') }} /></label>
      {form.enabled && <>
        <label><span>Default time</span><input type="time" required value={form.time}
          onChange={(event) => setForm({ ...form, time: event.target.value })} /></label>
        {trainingDays.length > 0 && <details>
          <summary className="button button-secondary">Different times by day <ChevronDown size={17} aria-hidden="true" /></summary>
          {trainingDays.map((day) => <div className="reminder-day" key={day}>
            <label><span>{day[0].toUpperCase() + day.slice(1)}</span><input type="time" value={form.overrides[day] || form.time}
              onChange={(event) => setForm({ ...form, overrides: { ...form.overrides, [day]: event.target.value === form.time ? '' : event.target.value } })} /></label>
            <button className="button button-secondary button-small" type="button" disabled={!form.overrides[day]} onClick={() => setForm({ ...form, overrides: { ...form.overrides, [day]: '' } })}>
              Use default
            </button>
          </div>)}
        </details>}
        {!trainingDays.length && !scheduleError && <p>Reminders follow the weekdays in your active program.</p>}
        <p>Times follow this phone. Android may deliver them later depending on its alarm settings.</p>
        {exact === 'denied' && <button type="button" className="button button-secondary" onClick={async () => {
          try {
            const setting = await LocalNotifications.changeExactNotificationSetting()
            setExact(setting.exact_alarm)
          } catch {
            setError('Open Android settings to allow exact alarms for PRime.')
          }
        }}><Clock size={17} aria-hidden="true" /> Open Android alarm settings</button>}
        {permission === 'denied' && <p className="status-banner">Notifications are blocked in Android settings.</p>}
      </>}
      <ErrorMessage message={scheduleError} onRetry={() => setLoadAttempt((value) => value + 1)} />
      <ErrorMessage message={error} />
      {status && <p className="status-banner success" role="status">{status}</p>}
      <button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Saving...' : 'Save reminders'}</button>
    </section>
  </form>
}

export default ReminderSettings
