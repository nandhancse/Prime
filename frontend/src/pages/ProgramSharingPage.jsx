import { Clipboard, Copy, Share2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getApiMessage } from '../api/errors.js'
import { createProgramShare, getProgramShare, importSharedProgram, previewSharedProgram, revokeProgramShare } from '../api/programs.js'
import ErrorMessage from '../components/ErrorMessage.jsx'
import LoadingSpinner from '../components/LoadingSpinner.jsx'
import PageHeader from '../components/PageHeader.jsx'

export function ShareProgramPage() {
  const { programId } = useParams()
  const [share, setShare] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const codeInput = useRef(null)

  useEffect(() => {
    const request = new AbortController()
    getProgramShare(programId, request.signal).then((data) => {
      if (!request.signal.aborted) setShare(data)
    }).catch((error) => {
      if (!request.signal.aborted) setError(getApiMessage(error, 'Share code could not be loaded.'))
    }).finally(() => {
      if (!request.signal.aborted) setLoading(false)
    })
    return () => request.abort()
  }, [programId])

  async function changeSharing(enabled) {
    setError('')
    setStatus('')
    setBusy(true)
    try {
      if (enabled) setShare(await createProgramShare(programId))
      else {
        await revokeProgramShare(programId)
        setShare(null)
        setStatus('Share code revoked.')
      }
    } catch (failure) {
      setError(getApiMessage(failure, 'Sharing could not be updated.'))
    } finally {
      setBusy(false)
    }
  }

  const code = share?.code?.match(/.{4}/g).join('-')

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code)
      setStatus('Share code copied.')
    } catch {
      codeInput.current?.focus()
      codeInput.current?.select()
      setStatus('Code selected. Use your device’s Copy command.')
    }
  }

  return <main className="app-page narrow-page">
    <PageHeader title="Share program" actions={<Link className="button button-secondary" to={`/programs/${programId}`}>Back to program</Link>} />
    <section className="progress-panel simple-form program-share-panel">
      <p>Share the schedule, exercises, sets, reps and rest times. The code lasts 7 days and anyone with it can copy the routine after signing in.</p>
      {loading ? <LoadingSpinner label="Loading sharing settings..." /> : code ? <>
        <label><span>Share code</span><input className="share-code" value={code} readOnly ref={codeInput} /></label>
        <p>Expires {new Date(share.expires_at).toLocaleDateString()}. To share later edits, revoke this code and create a fresh one.</p>
        <div className="card-actions wrap">
          <button type="button" className="button button-primary" onClick={copyCode} disabled={busy}><Copy size={17} aria-hidden="true" /> Copy code</button>
          <button type="button" className="button button-secondary" onClick={() => changeSharing(false)} disabled={busy}>Revoke code</button>
        </div>
      </> : <button type="button" className="button button-primary" onClick={() => changeSharing(true)} disabled={busy}>
        <Share2 size={17} aria-hidden="true" /> {busy ? 'Creating code…' : 'Create share code'}
      </button>}
      <ErrorMessage message={error} />
      {status && <p className="status-banner success" role="status">{status}</p>}
    </section>
  </main>
}

export function ImportProgramPage() {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [program, setProgram] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)

  async function submit(event) {
    event.preventDefault()
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      if (program) {
        const copy = await importSharedProgram(code)
        navigate(`/programs/${copy.id}`, { replace: true, state: { message: 'Shared program added.' } })
      } else {
        setProgram(await previewSharedProgram(code))
      }
    } catch (failure) {
      const missingCode = failure.response?.status === 404 && failure.response.data?.detail
      setError(missingCode || getApiMessage(failure, program ? 'The shared program could not be copied.' : 'The shared program could not be found.'))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return <main className="app-page narrow-page">
    <PageHeader title="Use a share code" actions={<Link className="button button-secondary" to="/programs">Back to programs</Link>} />
    <form className="progress-panel simple-form program-share-panel" onSubmit={submit}>
      <label><span>Program code</span><input placeholder="XXXX-XXXX-XXXX-XXXX" value={code} required maxLength={32} disabled={busy}
        autoCapitalize="characters" spellCheck={false} onChange={(event) => { setCode(event.target.value.toUpperCase()); setProgram(null); setError('') }} /></label>
      {program && <header className="shared-preview-heading" aria-live="polite">
        <h2>{program.name}</h2>
        <p>Save an editable copy. Activate it whenever you’re ready.</p>
      </header>}
      <ErrorMessage message={error} />
      <button type="submit" className="button button-primary" disabled={busy}>
        {program ? <Copy size={17} aria-hidden="true" /> : <Clipboard size={17} aria-hidden="true" />}
        {busy ? 'Working…' : program ? 'Save a copy' : 'Preview program'}
      </button>
      {program && <section className="shared-preview" aria-label="Shared workout days">
        {program.days.map((day, index) => <details key={index}>
          <summary><strong>{day.name}</strong><span><span className="shared-weekday">{day.day_of_week}</span> · {day.is_rest_day ? 'Rest' : `${day.exercises.length} ${day.exercises.length === 1 ? 'exercise' : 'exercises'}`}</span></summary>
          {day.exercises.length > 0 && <ul>{day.exercises.map((item, order) => <li key={order}><strong>{item.name}</strong><span>{item.sets} × {item.reps_min}–{item.reps_max} · {item.rest_seconds}s rest</span></li>)}</ul>}
        </details>)}
      </section>}
    </form>
  </main>
}
