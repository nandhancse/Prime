import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { AxiosError } from 'axios'
import api, { ACCESS_TOKEN_KEY, AUTH_LOGOUT_EVENT, REFRESH_TOKEN_KEY } from './axios.js'

const originalAdapter = api.defaults.adapter

beforeEach(() => {
  const tokens = new Map([[ACCESS_TOKEN_KEY, 'old-access'], [REFRESH_TOKEN_KEY, 'refresh-a']])
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => tokens.get(key) ?? null,
      setItem: (key, value) => tokens.set(key, value),
      removeItem: (key) => tokens.delete(key),
    },
  })
  globalThis.window = new EventTarget()
})

after(() => {
  api.defaults.adapter = originalAdapter
  delete globalThis.localStorage
  delete globalThis.window
})

function unauthorized(config) {
  throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, { status: 401 })
}

test('concurrent expired access requests share one refresh and each retry once', async () => {
  let refreshes = 0
  api.defaults.adapter = async (config) => {
    if (config.url === 'auth/token/refresh/') {
      refreshes += 1
      assert.equal(config.headers.Authorization, undefined)
      return { data: { access: 'fresh' } }
    }
    if (config.headers.Authorization === 'Bearer old-access') unauthorized(config)
    assert.equal(config.headers.Authorization, 'Bearer fresh')
    return { data: config.url }
  }
  const results = await Promise.all([api.get('programs/'), api.get('exercises/')])
  assert.deepEqual(results.map((result) => result.data), ['programs/', 'exercises/'])
  assert.equal(refreshes, 1)
})

test('expired refresh clears the session once while network failure preserves it', async () => {
  let logouts = 0
  window.addEventListener(AUTH_LOGOUT_EVENT, () => { logouts += 1 })
  api.defaults.adapter = async (config) => {
    if (config.url === 'auth/token/refresh/') throw new AxiosError('Offline', 'ERR_NETWORK', config)
    unauthorized(config)
  }
  await assert.rejects(api.get('programs/'), /Offline/)
  assert.equal(localStorage.getItem(REFRESH_TOKEN_KEY), 'refresh-a')
  assert.equal(logouts, 0)

  api.defaults.adapter = async (config) => unauthorized(config)
  await Promise.allSettled([api.get('programs/'), api.get('exercises/')])
  assert.equal(localStorage.getItem(REFRESH_TOKEN_KEY), null)
  assert.equal(logouts, 1)
})

test('late refresh cannot restore a signed-out session or overwrite a new login', async () => {
  const started = Promise.withResolvers()
  const response = Promise.withResolvers()
  api.defaults.adapter = async (config) => {
    if (config.url === 'auth/token/refresh/') {
      started.resolve()
      return response.promise
    }
    unauthorized(config)
  }
  const pending = assert.rejects(api.get('programs/'), { code: 'ERR_CANCELED' })
  await started.promise
  localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-b')
  localStorage.setItem(ACCESS_TOKEN_KEY, 'access-b')
  response.resolve({ data: { access: 'late-access-a' } })
  await pending
  assert.equal(localStorage.getItem(ACCESS_TOKEN_KEY), 'access-b')
})

test('public login sends no stale bearer token or refresh request', async () => {
  api.defaults.adapter = async (config) => {
    assert.equal(config.url, 'auth/login/')
    assert.equal(config.headers.Authorization, undefined)
    unauthorized(config)
  }
  await assert.rejects(api.post('auth/login/'), /Unauthorized/)
  assert.equal(localStorage.getItem(REFRESH_TOKEN_KEY), 'refresh-a')
})
