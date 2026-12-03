import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ACCESS_TOKEN_KEY,
  AUTH_LOGOUT_EVENT,
  REFRESH_TOKEN_KEY,
} from '../api/axios.js'
import {
  getProfile,
  loginAccount,
  loginWithGoogleAccount,
  registerAccount,
} from '../api/auth.js'
import { getApiMessage } from '../api/errors.js'
import ErrorMessage from '../components/ErrorMessage.jsx'
import AuthContext from './authContext.js'

function hasStoredSession() {
  return Boolean(localStorage.getItem(ACCESS_TOKEN_KEY) || localStorage.getItem(REFRESH_TOKEN_KEY))
}


export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(hasStoredSession)
  const [sessionError, setSessionError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const version = useRef(0)
  const navigate = useNavigate()

  const clearSession = useCallback(() => {
    version.current += 1
    localStorage.removeItem(ACCESS_TOKEN_KEY)
    localStorage.removeItem(REFRESH_TOKEN_KEY)
    setUser(null)
    setSessionError('')
    setLoading(false)
  }, [])

  const logout = useCallback(() => {
    clearSession()
    navigate('/login', { replace: true })
  }, [clearSession, navigate])

  useEffect(() => {
    function handleExpiredSession() {
      logout()
    }
    function handleSharedSession(event) {
      if (event.key !== REFRESH_TOKEN_KEY && event.key !== null) return
      if (event.newValue !== localStorage.getItem(REFRESH_TOKEN_KEY)) return
      if (!event.newValue) {
        logout()
        return
      }
      version.current += 1
      setUser(null)
      setSessionError('')
      setLoading(true)
      setLoadAttempt((attempt) => attempt + 1)
    }

    window.addEventListener(AUTH_LOGOUT_EVENT, handleExpiredSession)
    window.addEventListener('storage', handleSharedSession)
    return () => {
      window.removeEventListener(AUTH_LOGOUT_EVENT, handleExpiredSession)
      window.removeEventListener('storage', handleSharedSession)
    }
  }, [logout])

  useEffect(() => {
    if (!hasStoredSession()) return undefined
    const request = new AbortController()
    const requestVersion = version.current
    const isCurrent = () => !request.signal.aborted && version.current === requestVersion

    async function loadCurrentUser() {
      try {
        const profile = await getProfile(request.signal)
        if (isCurrent()) {
          setUser(profile)
        }
      } catch (error) {
        if (isCurrent()) {
          setSessionError(getApiMessage(error, 'Your account could not be loaded.'))
        }
      } finally {
        if (isCurrent()) {
          setLoading(false)
        }
      }
    }

    loadCurrentUser()

    return () => request.abort()
  }, [loadAttempt])

  const establishSession = useCallback(async (authenticate) => {
    const requestVersion = ++version.current
    const response = await authenticate()
    if (version.current !== requestVersion) throw new Error('The sign-in attempt changed.')
    setLoading(true)
    localStorage.setItem(ACCESS_TOKEN_KEY, response.access)
    localStorage.setItem(REFRESH_TOKEN_KEY, response.refresh)
    try {
      const profile = await getProfile()
      if (version.current !== requestVersion) throw new Error('The sign-in attempt changed.')
      setUser(profile)
      setSessionError('')
      setLoading(false)
      return profile
    } catch (error) {
      if (version.current === requestVersion) {
        setSessionError(getApiMessage(error, 'Your account could not be loaded.'))
        setLoading(false)
      }
      throw error
    }
  }, [])

  const login = useCallback(async (credentials) => {
    return establishSession(() => loginAccount(credentials))
  }, [establishSession])

  const loginWithGoogle = useCallback(async (credential) => {
    return establishSession(() => loginWithGoogleAccount(credential))
  }, [establishSession])

  const register = useCallback(async (accountData) => {
    return establishSession(() => registerAccount(accountData))
  }, [establishSession])

  const updateUser = useCallback((profile) => {
    setUser(profile)
  }, [])

  const value = useMemo(
    () => ({
      user,
      loading,
      login,
      loginWithGoogle,
      register,
      logout,
      updateUser,
      isAuthenticated: Boolean(user),
    }),
    [loading, login, loginWithGoogle, logout, register, updateUser, user],
  )

  if (sessionError) return (
    <main className="app-page">
      <ErrorMessage message={sessionError} onRetry={() => {
        setSessionError('')
        setLoading(hasStoredSession())
        setLoadAttempt((attempt) => attempt + 1)
      }} />
      <button className="button button-secondary" type="button" onClick={logout}>Sign out</button>
    </main>
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
