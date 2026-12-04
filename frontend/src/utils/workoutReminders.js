import { LocalNotifications } from '@capacitor/local-notifications'
import { getWorkoutCalendar } from '../api/progress.js'
import { readReminderSettings, reminderIdBase, reminderPlan } from './reminderSettings.js'

let queue = Promise.resolve()

export function syncWorkoutReminders(account, signal) {
  const work = queue.catch(() => {}).then(async () => {
    if (signal?.aborted) return
    const settings = account ? readReminderSettings(account) : null
    const ready = settings?.enabled && (await LocalNotifications.checkPermissions()).display === 'granted'
    const calendar = ready ? await getWorkoutCalendar(undefined, signal) : null
    if (signal?.aborted) return
    const desired = calendar ? reminderPlan(calendar.schedule, calendar.today, settings) : []
    const { notifications } = await LocalNotifications.getPending()
    const pending = notifications.filter(({ id }) => id >= reminderIdBase + 19000101 && id <= reminderIdBase + 99981231)
    if (signal?.aborted) return
    // Android replaces an alarm with the same ID. Schedule first, then cancel dates removed from the plan.
    if (desired.length) {
      await LocalNotifications.createChannel({ id: 'workout-reminders', name: 'Workout reminders', importance: 4 })
      await LocalNotifications.schedule({ notifications: desired })
    }
    const desiredIds = new Set(desired.map(({ id }) => id))
    const obsolete = pending.filter(({ id }) => !desiredIds.has(id)).map(({ id }) => ({ id }))
    if (obsolete.length) await LocalNotifications.cancel({ notifications: obsolete })
    return calendar?.schedule || []
  })
  queue = work
  return work
}
