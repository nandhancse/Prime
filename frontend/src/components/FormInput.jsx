import { Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'

function FormInput({ id, label, error, hint, type, ...inputProps }) {
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const [visible, setVisible] = useState(false)
  const password = type === 'password'

  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <div className={password ? 'password-field' : undefined}>
      <input
        id={id}
        type={password && visible ? 'text' : type}
        aria-describedby={error ? errorId : hint ? hintId : undefined}
        aria-invalid={Boolean(error)}
        className={error ? 'has-error' : ''}
        {...inputProps}
      />
      {password && <button className="password-toggle" type="button" aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`} onClick={() => setVisible(!visible)}>
        {visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
      </button>}
      </div>
      {hint && !error && <small className="field-hint" id={hintId}>{hint}</small>}
      {error && (
        <p className="field-error" id={errorId}>
          {error}
        </p>
      )}
    </div>
  )
}

export default FormInput
