import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import welcomePhoto from '../assets/welcome-dumbbells.webp'
import '../styles/auth.css'

function LandingPage() {
  return (
    <main className="welcome-page">
      <header className="welcome-brand">PRime</header>
      <img className="welcome-photo" src={welcomePhoto} alt="" fetchPriority="high" />
      <section className="welcome-copy">
        <h1>Your training.<br />All in one place.</h1>
        <p>Plan workouts, log your sets, and see your progress.</p>
        <div className="welcome-actions">
          <Link className="button button-primary" to="/register">Create account <ArrowRight size={20} aria-hidden="true" /></Link>
          <Link className="button button-secondary" to="/login">Sign in</Link>
        </div>
      </section>
    </main>
  )
}

export default LandingPage
