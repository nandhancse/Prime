import { ChevronDown, ChevronUp, Pause, Play, SkipForward } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { secondsRemaining } from '../utils/workoutDraft.js'


function RestTimer({ duration, startedAt, onSkip }) {
  const [deadline, setDeadline] = useState(startedAt + duration * 1000)
  const [pausedRemaining, setPausedRemaining] = useState(null)
  const [now, setNow] = useState(Date.now)
  const [minimized, setMinimized] = useState(false)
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
  }, [remaining])

  const minutes = Math.floor(remaining / 60)
  const seconds = String(remaining % 60).padStart(2, '0')

  return (
    <aside className={`rest-timer${minimized ? ' minimized' : ''}`} aria-live="polite">
      <button className="rest-timer-main" type="button" onClick={() => setMinimized((value) => !value)}>
        <span>{remaining === 0 ? 'Rest done' : 'Rest'}</span>
        <strong>{minutes}:{seconds}</strong>
        {minimized ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
      </button>
      {!minimized && <div className="rest-timer-actions">
        <button type="button" onClick={addTime}>+15</button>
        <button type="button" onClick={togglePause}>{pausedRemaining !== null ? <Play size={17} /> : <Pause size={17} />}{pausedRemaining !== null ? 'Resume' : 'Pause'}</button>
        <button type="button" onClick={onSkip}><SkipForward size={17} />Skip</button>
      </div>}
    </aside>
  )
}

export default RestTimer
