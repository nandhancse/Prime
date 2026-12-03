import { localDateValue } from './format.js'

export const reminderChanged = 'prime:workout-schedule-changed'
export const reminderIdBase = 100000000
export const validTime = (time) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)
const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
export const reminderDefaults = { enabled: false, time: '16:00', overrides: {} }

export function readReminderSettings(account) {
  try {
    const result = JSON.parse(localStorage.getItem('prime:reminders:' + account))
    if (result && validTime(result.time)) {
      const overrides = Object.fromEntries(days.filter((day) => validTime(result.overrides?.[day]))
        .map((day) => [day, result.overrides[day]]))
      return { enabled: result.enabled === true, time: result.time, overrides }
    }
  } catch {
    // An unreadable preference falls back to reminders off.
  }
  return reminderDefaults
}

export function writeReminderSettings(account, settings) {
  localStorage.setItem('prime:reminders:' + account, JSON.stringify(settings))
}

export function notifyScheduleChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(reminderChanged))
}

export function reminderPlan(schedule, today, settings, now = new Date()) {
  const trainingDays = new Map(schedule.filter((entry) => !entry.rest).map((entry) => [entry.weekday, entry.name]))
  const notifications = []
  if (!settings.enabled) return notifications
  for (let offset = 0; offset < 56; offset += 1) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12)
    const weekday = days[at.getDay()]
    const date = localDateValue(at)
    const name = trainingDays.get(weekday)
    if (!name || (date === today?.date && (today.plan_status || today.status) !== 'scheduled')) continue
    const [hour, minute] = (settings.overrides[weekday] || settings.time).split(':').map(Number)
    at.setHours(hour, minute, 0, 0)
    if (at <= now) continue
    notifications.push({
      id: reminderIdBase + Number(date.replaceAll('-', '')),
      title: 'Time for today’s workout?',
      body: new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(at) + ' · ' + name,
      smallIcon: 'prime_reminder_icon',
      schedule: { at, allowWhileIdle: true },
      channelId: 'workout-reminders',
      extra: { primeWorkout: true },
    })
  }
  return notifications
}
