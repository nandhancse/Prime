import { getApiMessage } from '../api/errors.js'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { activateProgram, getPrograms } from '../api/programs.js'
import EmptyState from '../components/EmptyState.jsx'
import ErrorMessage from '../components/ErrorMessage.jsx'
import LoadingSpinner from '../components/LoadingSpinner.jsx'
import PageHeader from '../components/PageHeader.jsx'


function ProgramsPage() {
  const [programs, setPrograms] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const loadPrograms = useCallback(async () => {
    try {
      setPrograms(await getPrograms())
    } catch (error) {
      setError(getApiMessage(error, 'Your workout programs could not be loaded.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadPrograms()
  }, [loadPrograms])

  function reload() {
    setLoading(true)
    setError('')
    loadPrograms()
  }

  async function handleActivate(id) {
    setBusyId(id)
    setMessage('')
    try {
      await activateProgram(id)
      setMessage('Active program updated.')
      await loadPrograms()
    } catch (error) {
      setError(getApiMessage(error, 'The program could not be activated.'))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <main className="app-page">
      <PageHeader
        title="Programs"
        actions={<>
          <Link className="button button-secondary button-small" to="/programs/import"><Link2 size={17} aria-hidden="true" /> Use share code</Link>
          <Link className="button button-primary button-small" to="/programs/new"><Plus size={17} aria-hidden="true" /> New Program</Link>
        </>}
      />

      {message && <p className="status-banner success" role="status">{message}</p>}
      <ErrorMessage message={error} onRetry={reload} />

      {loading ? (
        <LoadingSpinner label="Loading workout programs..." />
      ) : error && programs.length === 0 ? null : programs.length === 0 ? (
        <EmptyState
          title="No program yet."
          message="Create your first one."
        >
          <Link className="button button-primary" to="/programs/new">Create your first program</Link>
        </EmptyState>
      ) : (
        <section className="program-grid">
          {programs.map((program) => (
            <article className={`program-card${program.is_active ? ' active' : ''}`} key={program.id}>
              <div className="program-card-topline">
                {program.is_active && <span className="badge active">Active</span>}
              </div>
              <h2>{program.name}</h2>
              <p>{program.day_count} {program.day_count === 1 ? 'day' : 'days'}</p>
              <div className="card-actions wrap">
                <Link className="button button-secondary button-small" to={`/programs/${program.id}`}>Open</Link>
                {!program.is_active && (
                  <button className="text-button accent" type="button" disabled={busyId === program.id} onClick={() => handleActivate(program.id)}>
                    {busyId === program.id ? 'Activating...' : 'Activate'}
                  </button>
                )}
              </div>
            </article>
          ))}
        </section>
      )}

    </main>
  )
}

export default ProgramsPage
import { Link2, Plus } from 'lucide-react'
