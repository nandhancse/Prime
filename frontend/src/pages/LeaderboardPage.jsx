import { useEffect, useState } from 'react'
import { getApiMessage, getApiErrors } from '../api/errors.js'
import { updateProfile } from '../api/profile.js'
import { getLeaderboard } from '../api/progress.js'
import EmptyState from '../components/EmptyState.jsx'
import ErrorMessage from '../components/ErrorMessage.jsx'
import LoadingSpinner from '../components/LoadingSpinner.jsx'
import PageHeader from '../components/PageHeader.jsx'
import { useAuth } from '../context/useAuth.js'

const periods = [['weekly', 'Weekly'], ['monthly', 'Monthly'], ['all', 'All time']]
const number = (value) => Number(value).toLocaleString()

function LeaderboardPage() {
  const { user, updateUser } = useAuth()
  const [period, setPeriod] = useState('weekly')
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const [name, setName] = useState(user.leaderboard_name || '')
  const [saving, setSaving] = useState(false)
  const [privacyError, setPrivacyError] = useState('')
  const key = period + ':' + attempt
  const current = result?.key === key ? result : null

  useEffect(() => {
    const controller = new AbortController()
    getLeaderboard(period, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ key, data })
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ key, error: getApiMessage(error, 'Rankings could not be loaded.') })
    })
    return () => controller.abort()
  }, [period, key])

  async function updateVisibility(optIn) {
    setSaving(true)
    setPrivacyError('')
    try {
      const profile = await updateProfile(optIn
        ? { leaderboard_opt_in: true, leaderboard_name: name.trim() }
        : { leaderboard_opt_in: false })
      updateUser(profile)
      setAttempt((value) => value + 1)
    } catch (error) {
      const errors = getApiErrors(error, 'Leaderboard preferences could not be saved.')
      setPrivacyError(errors.leaderboard_name || errors.form)
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="app-page narrow-page leaderboard-page">
      <PageHeader title="Leaderboard" />
      <form className="progress-panel simple-form" onSubmit={(event) => { event.preventDefault(); updateVisibility(true) }}>
        <div>
          <h2>{user.leaderboard_opt_in ? 'Your leaderboard profile' : 'Join the leaderboard'}</h2>
          <p>Share your public name, XP, level, and rank with other PRime members. Participation is optional.</p>
        </div>
        <label><span>Public name (optional)</span><input value={name} onChange={(event) => setName(event.target.value)} maxLength={48} disabled={saving} placeholder="Use your display name" /></label>
        {privacyError && <p className="status-banner error" role="alert">{privacyError}</p>}
        <div className="leaderboard-actions">
          <button type="submit" className="button button-primary" disabled={saving}>{user.leaderboard_opt_in ? 'Save public name' : 'Join leaderboard'}</button>
          {user.leaderboard_opt_in && <button type="button" className="button button-secondary" onClick={() => updateVisibility(false)} disabled={saving}>Opt out</button>}
        </div>
      </form>
      <div className="tabs compact-tabs" aria-label="Ranking period">
        {periods.map(([value, label]) => <button key={value} type="button" aria-pressed={period === value}
          className={period === value ? 'active' : ''} onClick={() => setPeriod(value)}>{label}</button>)}
      </div>
      <p className="leaderboard-caption">Rank reflects training XP. New weeks start Monday and new months start on the first, at midnight UTC.</p>
      {!current && <LoadingSpinner label="Loading rankings..." />}
      <ErrorMessage message={current?.error} onRetry={() => setAttempt((value) => value + 1)} />
      {current?.data && <>
        {user.leaderboard_opt_in && <div className="progress-panel own-rank" aria-live="polite">
          <span>Your position</span>
          <strong>{current.data.my_position ? '#'+number(current.data.my_position.rank) : 'Unranked this period'}</strong>
          {current.data.my_position && <span>{number(current.data.my_position.xp)} XP · Level {current.data.my_position.level}</span>}
        </div>}
        {current.data.rankings.length ? <table className="leaderboard-table" aria-label="Training XP rankings">
          <thead><tr><th scope="col">Rank</th><th scope="col">Athlete</th><th scope="col">XP</th><th scope="col">Level</th></tr></thead>
          <tbody>{current.data.rankings.map((row, index) => <tr key={index} className={row.is_you ? 'is-you' : ''}>
            <td>{number(row.rank)}</td><th scope="row">{row.display_name}{row.is_you && <small> You</small>}</th>
            <td>{number(row.xp)}</td><td>{number(row.level)}</td>
          </tr>)}</tbody>
        </table> : <EmptyState title="No rankings yet." message="Rankings appear when an opted-in member earns workout XP in this period." />}
      </>}
    </main>
  )
}

export default LeaderboardPage
