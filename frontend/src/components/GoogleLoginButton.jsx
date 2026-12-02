import { Capacitor, registerPlugin } from '@capacitor/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getApiMessage } from '../api/errors.js'
import { useAuth } from '../context/useAuth.js'


const GoogleAuth = registerPlugin('GoogleAuth')
const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()
let scriptPromise
let activeCredentialHandler
let initializedClientId

function loadGoogleIdentityServices() {
  if (window.google?.accounts?.id) return Promise.resolve()
  if (scriptPromise) return scriptPromise

  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = resolve
    script.onerror = () => {
      script.remove()
      scriptPromise = undefined
      reject(new Error('Google sign-in could not be loaded.'))
    }
    document.head.appendChild(script)
  })
  return scriptPromise
}

function GoogleLoginButton({ onError, disabled }) {
  const containerRef = useRef(null)
  const onErrorRef = useRef(onError)
  const [busy, setBusy] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const pending = useRef(false)
  const disabledRef = useRef(disabled)
  const { loginWithGoogle } = useAuth()
  const navigate = useNavigate()
  const native = Capacitor.isNativePlatform()
  useEffect(() => {
    onErrorRef.current = onError
    disabledRef.current = disabled
  }, [onError, disabled])

  const finishLogin = useCallback(async (credential) => {
    setBusy(true)
    onErrorRef.current('')
    try {
      const profile = await loginWithGoogle(credential)
      navigate(profile.onboarding_completed ? '/dashboard' : '/onboarding', { replace: true })
    } catch (error) {
      onErrorRef.current(getApiMessage(error, 'Google sign-in failed. Try again.'))
    } finally {
      setBusy(false)
    }
  }, [loginWithGoogle, navigate])

  useEffect(() => {
    if (native || !clientId || !containerRef.current) return undefined
    let active = true
    const handler = (response) => {
      if (!active || !response.credential || pending.current || disabledRef.current) return
      pending.current = true
      finishLogin(response.credential).finally(() => { pending.current = false })
    }
    activeCredentialHandler = handler

    loadGoogleIdentityServices()
      .then(() => {
        if (!active) return
        if (initializedClientId !== clientId) {
          window.google.accounts.id.initialize({
            client_id: clientId,
            callback: (response) => activeCredentialHandler?.(response),
          })
          initializedClientId = clientId
        }
        window.google.accounts.id.renderButton(containerRef.current, {
          type: 'standard',
          theme: 'filled_black',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          width: Math.min(containerRef.current.clientWidth, 360),
        })
      })
      .catch((error) => {
        if (!active) return
        setLoadFailed(true)
        onErrorRef.current(error.message)
      })

    return () => {
      active = false
      if (activeCredentialHandler === handler) activeCredentialHandler = undefined
    }
  }, [finishLogin, native, loadAttempt])

  async function startNativeLogin() {
    if (!clientId || pending.current || disabled) return
    pending.current = true
    setBusy(true)
    onErrorRef.current('')
    try {
      const result = await GoogleAuth.signIn({ serverClientId: clientId })
      await finishLogin(result.credential)
    } catch (error) {
      if (error?.code !== 'CANCELLED') onErrorRef.current(error?.message || 'Google sign-in is unavailable.')
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  if (!clientId) {
    return <button className="google-native-button" type="button" disabled>Continue with Google</button>
  }

  if (native) {
    return <button className="google-native-button" type="button" onClick={startNativeLogin} disabled={busy || disabled}>{busy ? 'Connecting...' : 'Continue with Google'}</button>
  }

  return <>
    <div className="google-button-container" ref={containerRef} inert={busy || disabled} aria-label="Continue with Google" />
    {loadFailed && <button className="google-native-button" type="button" disabled={disabled} onClick={() => {
      onErrorRef.current('')
      setLoadFailed(false)
      setLoadAttempt((attempt) => attempt + 1)
    }}>Retry Google sign-in</button>}
  </>
}

export default GoogleLoginButton
