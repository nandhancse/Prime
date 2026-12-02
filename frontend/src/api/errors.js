function validationMessage(value) {
  if (Array.isArray(value)) return value.map(validationMessage).filter(Boolean).join(' ')
  if (value && typeof value === 'object') {
    return Object.entries(value).map(([field, nested]) => {
      const message = validationMessage(nested)
      return message && `${field.replaceAll('_', ' ')}: ${message}`
    }).filter(Boolean).join(' ')
  }
  return typeof value === 'string' ? value : ''
}

export function getApiErrors(error, fallbackMessage) {
  const status = error.response?.status
  if (['ECONNABORTED', 'ETIMEDOUT'].includes(error.code) || status === 504) {
    return { form: 'PRime took too long to respond. Try again.', retry: true }
  }
  if (!error.response) {
    return { form: "Can't connect to PRime. Check your internet connection and try again.", retry: true }
  }
  if (status === 401 && error.config?.url?.includes('auth/login/')) {
    return { form: 'Incorrect username or password.' }
  }
  if (status === 404 && error.response.data?.message !== 'Application not found') {
    return { form: 'This item could not be found.' }
  }
  if (status === 404) return { form: 'PRime is temporarily unavailable. Try again.', retry: true }
  if (status >= 500) {
    const detail = error.response.data?.detail
    return { form: typeof detail === 'string' ? detail : 'PRime is temporarily unavailable. Try again.', retry: true }
  }

  const data = error.response.data
  const errors = Object.create(null)
  if (data && typeof data === 'object') {
    for (const [field, value] of Object.entries(data)) {
      const message = validationMessage(value)
      if (!message) continue
      if (field === 'username' && /already exists/i.test(message)) {
        errors.username = 'That username is already taken.'
      } else if (['detail', 'message', 'non_field_errors'].includes(field)) {
        errors.form = [errors.form, message].filter(Boolean).join(' ')
      } else {
        errors[field] = message
      }
    }
  }
  return Object.keys(errors).length ? { ...errors } : { form: fallbackMessage }
}

export function getApiMessage(error, fallbackMessage) {
  const errors = getApiErrors(error, fallbackMessage)
  return errors.form || Object.values(errors).filter((value) => typeof value === 'string').join(' ') || fallbackMessage
}
