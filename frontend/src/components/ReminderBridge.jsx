import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'
import { reminderChanged } from '../utils/reminderSettings.js'
import { syncWorkoutReminders } from '../utils/workoutReminders.js'

function ReminderBridge() {
  const { user, loading } = useAuth()
  const account = user?.onboarding_completed ? user.username : null
  const navigate = useNavigate()

  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android' || loading) return undefined
    let request
    function refresh() {
      request?.abort()
      request = new AbortController()
      const signal = request.signal
      syncWorkoutReminders(account, signal).catch((error) => {
        if (!signal.aborted) console.warn('PRime could not refresh workout reminders.', error.message)
      })
    }
    window.addEventListener(reminderChanged, refresh)
    const appListener = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) refresh()
    })
    refresh()
    return () => {
      request?.abort()
      window.removeEventListener(reminderChanged, refresh)
      appListener.then((handle) => handle.remove()).catch(() => {})
    }
  }, [account, loading])

  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') return undefined
    const action = LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
      if (notification.extra?.primeWorkout) navigate('/dashboard', { replace: true })
    })
    return () => { action.then((handle) => handle.remove()).catch(() => {}) }
  }, [navigate])
  return null
}

export default ReminderBridge
