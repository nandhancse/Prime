import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'


function NativeBackHandler() {
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined
    let listener
    let removed = false

    CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (removed) return
      const event = new Event('prime:native-back', { cancelable: true })
      if (!window.dispatchEvent(event)) return

      if (location.pathname.startsWith('/workout/')) {
        navigate('/dashboard')
      } else if (['/', '/dashboard', '/onboarding'].includes(location.pathname)) {
        CapacitorApp.minimizeApp()
      } else if (canGoBack && window.history.state?.idx > 0) {
        navigate(-1)
      } else if (['/login', '/register'].includes(location.pathname)) {
        navigate('/', { replace: true })
      } else {
        navigate('/dashboard', { replace: true })
      }
    }).then((handle) => {
      if (removed) handle.remove()
      else listener = handle
    })

    return () => {
      removed = true
      listener?.remove()
    }
  }, [location.pathname, navigate])

  return null
}

export default NativeBackHandler
