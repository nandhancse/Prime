import assert from 'node:assert/strict'
import test from 'node:test'
import { getApiErrors, getApiMessage } from './errors.js'

test('offline, timeout, server and missing item errors give different messages', () => {
  assert.match(getApiErrors({}, 'Fallback').form, /internet connection/)
  assert.match(getApiErrors({ code: 'ETIMEDOUT' }, 'Fallback').form, /too long/)
  assert.match(getApiErrors({ response: { status: 502 } }, 'Fallback').form, /temporarily unavailable/)
  assert.deepEqual(getApiErrors({ response: { status: 404 } }, 'Fallback'), { form: 'This item could not be found.' })
  assert.match(getApiErrors({ response: { status: 404, data: { message: 'Application not found' } } }, 'Fallback').form, /temporarily unavailable/)
})

test('login errors and username conflicts get actionable messages', () => {
  assert.equal(getApiErrors({
    config: { url: 'auth/login/' },
    response: { status: 401, data: { detail: 'technical text' } },
  }, 'Fallback').form, 'Incorrect username or password.')
  assert.equal(getApiErrors({
    response: { status: 400, data: { username: ['A user with this username already exists.'] } },
  }, 'Fallback').username, 'That username is already taken.')
})

test('nested validation, missing Google configuration and field-only responses stay readable', () => {
  assert.equal(getApiMessage({
    response: { status: 400, data: { days: [{ exercises: [{ target_reps_max: ['Must be at least 8.'] }] }] } },
  }, 'Fallback'), 'exercises: target reps max: Must be at least 8.')
  assert.equal(getApiMessage({
    response: { status: 503, data: { detail: 'Google login is not configured.' } },
  }, 'Fallback'), 'Google login is not configured.')
})
