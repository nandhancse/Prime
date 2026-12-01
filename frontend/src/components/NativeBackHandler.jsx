import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { useEffect, useEffectEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'


function NativeBackHandler() {
  const location = useLocation()
  const navigate = useNavigate()

  const onBack = useEffectEvent(({ canGoBack }) => {
    const event = new Event('prime:native-back', { cancelable: true })
    if (!window.dispatchEvent(event)) return

    if (location.pathname.startsWith('/workout/')) {
      navigate('/dashboard', { replace: true })
    } else if (['/', '/dashboard', '/onboarding'].includes(location.pathname)) {
      CapacitorApp.minimizeApp()
    } else if (canGoBack && window.history.state?.idx > 0) {
      navigate(-1)
    } else if (['/login', '/register'].includes(location.pathname)) {
      navigate('/', { replace: true })
    } else {
      navigate('/dashboard', { replace: true })
    }
  })

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined
    let removed = false
    const listener = CapacitorApp.addListener('backButton', (event) => {
      if (!removed) onBack(event)
    })
    return () => {
      removed = true
      listener.then((handle) => handle.remove())
    }
  }, [])

  return null
}

export default NativeBackHandler
