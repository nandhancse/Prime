import axios from 'axios'

const configuredBaseUrl = import.meta.env?.VITE_API_BASE_URL || '/api/'

export const API_BASE_URL = configuredBaseUrl.replace(/\/+$/, '') + '/'
export const ACCESS_TOKEN_KEY = 'prime_access_token'
export const REFRESH_TOKEN_KEY = 'prime_refresh_token'
export const AUTH_LOGOUT_EVENT = 'prime:auth-logout'

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
})
const publicPaths = new Set(['auth/login/', 'auth/register/', 'auth/google/', 'auth/token/refresh/', 'health/'])
const refreshRequests = new Map()

api.interceptors.request.use((config) => {
  config.headers.set('X-Prime-Timezone', Intl.DateTimeFormat().resolvedOptions().timeZone)
  if (publicPaths.has(config.url)) return config
  const access = localStorage.getItem(ACCESS_TOKEN_KEY)
  const session = localStorage.getItem(REFRESH_TOKEN_KEY)
  if (config._retry && config._sessionToken !== session) {
    throw new axios.CanceledError('The signed-in account changed.')
  }
  config._sessionToken = session
  config._accessToken = access
  if (access) config.headers.Authorization = 'Bearer ' + access
  return config
})

function expireSession() {
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  window.dispatchEvent(new Event(AUTH_LOGOUT_EVENT))
}

api.interceptors.response.use(undefined, async (error) => {
  const request = error.config
  if (error.response?.status !== 401 || !request || request.signal?.aborted || publicPaths.has(request.url)) throw error
  const token = request._sessionToken
  const access = localStorage.getItem(ACCESS_TOKEN_KEY)
  if (token !== localStorage.getItem(REFRESH_TOKEN_KEY)) throw error
  if (!token || request._retry) {
    if (request._accessToken === access) expireSession()
    throw error
  }

  request._retry = true
  if (access && access !== request._accessToken) return api(request)

  try {
    if (!refreshRequests.has(token)) {
      const pending = api.post('auth/token/refresh/', { refresh: token })
        .then(({ data }) => {
          if (token === localStorage.getItem(REFRESH_TOKEN_KEY)) {
            localStorage.setItem(ACCESS_TOKEN_KEY, data.access)
          }
        })
        .finally(() => refreshRequests.delete(token))
      refreshRequests.set(token, pending)
    }
    await refreshRequests.get(token)
  } catch (refreshError) {
    if ([400, 401].includes(refreshError.response?.status) && token === localStorage.getItem(REFRESH_TOKEN_KEY)) {
      expireSession()
    }
    throw refreshError
  }
  return api(request)
})

export default api
