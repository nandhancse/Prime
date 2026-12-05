import { Pause, Play, SkipForward } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { secondsRemaining } from '../utils/workoutDraft.js'


function RestTimer({ duration, startedAt, onSkip, onFinished, nextLabel }) {
  const [deadline, setDeadline] = useState(startedAt + duration * 1000)
  const [pausedRemaining, setPausedRemaining] = useState(null)
  const [now, setNow] = useState(Date.now)
  const sounded = useRef(false)
  const remaining = pausedRemaining ?? secondsRemaining(deadline, now)
  const finished = remaining === 0

  useEffect(() => {
    if (pausedRemaining !== null || finished) return undefined
    const update = () => setNow(Date.now())
    const interval = window.setInterval(update, 250)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', update)
    }
  }, [pausedRemaining, finished])

  function togglePause() {
    const timestamp = Date.now()
    if (pausedRemaining === null) {
      setPausedRemaining(secondsRemaining(deadline, timestamp))
    } else {
      setDeadline(timestamp + pausedRemaining * 1000)
      setNow(timestamp)
      setPausedRemaining(null)
    }
  }

  function addTime() {
    sounded.current = false
    const timestamp = Date.now()
    if (pausedRemaining === null) {
      setDeadline(Math.max(deadline, timestamp) + 15000)
      setNow(timestamp)
    } else {
      setPausedRemaining(pausedRemaining + 15)
    }
  }

  useEffect(() => {
    if (remaining !== 0 || sounded.current) return
    sounded.current = true
    onFinished()
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext
      if (!AudioContext) return
      const context = new AudioContext()
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.frequency.value = 740
      gain.gain.setValueAtTime(0.06, context.currentTime)
      oscillator.start()
      oscillator.stop(context.currentTime + 0.16)
      oscillator.onended = () => context.close()
    } catch {
      // Audio is optional and may be blocked by browser policy.
    }
  }, [onFinished, remaining])

  const minutes = Math.floor(remaining / 60)
  const seconds = String(remaining % 60).padStart(2, '0')

  return (
    <aside className="session-rest" aria-label="Rest">
      <div className="session-rest-clock" role="timer" aria-label="Rest remaining">
        <strong>{minutes}:{seconds}</strong>
        <span>Rest remaining</span>
      </div>
      {nextLabel && <p>Up next · {nextLabel}</p>}
      <div className="session-rest-controls">
        <button className="button button-secondary button-small" type="button" onClick={addTime}>+15 sec</button>
        <button className="button button-secondary button-small" type="button" onClick={togglePause}>{pausedRemaining !== null ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}{pausedRemaining !== null ? 'Resume' : 'Pause'}</button>
        <button className="button button-secondary button-small" type="button" onClick={onSkip}><SkipForward size={16} aria-hidden="true" />Skip rest</button>
      </div>
    </aside>
  )
}

export default RestTimer
