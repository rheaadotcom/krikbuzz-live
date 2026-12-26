import { useEffect, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link, matchPath, useLocation, useNavigate } from 'react-router-dom'
import Score from './Score'
import { Prediction, Assistant, Community } from './Previews'
import { createMatchClient } from './live/contract'

function Account({ signup = false }: { signup?: boolean }) {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return <>
    <p>{signup ? 'Create a fan account to save Ask the Match conversations.' : 'Sign in to use the authenticated AI match analyst.'}</p>
    <form className="account-form" onSubmit={async event => {
      event.preventDefault()
      setBusy(true)
      setError('')
      try {
        const client = createMatchClient(import.meta.env.VITE_API_BASE_URL || window.location.origin)
        const response = signup
          ? await client.signup({ name, email, password })
          : await client.login({ email, password })
        const data = response as { data: { token: string } }
        localStorage.setItem('krikbuzz_token', data.data.token)
        navigate('/match/demo')
      } catch {
        setError(signup ? 'Account creation failed.' : 'Sign in failed. Check your credentials.')
      } finally {
        setBusy(false)
      }
    }}>
      {signup && <label>Name<input value={name} minLength={1} maxLength={64} required
        onChange={event => setName(event.target.value)}/></label>}
      <label>Email<input type="email" value={email} maxLength={254} required
        onChange={event => setEmail(event.target.value)}/></label>
      <label>Password<input type="password" value={password} minLength={8} maxLength={72} required
        onChange={event => setPassword(event.target.value)}/></label>
      <button className="button primary" disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}</button>
      {error && <p role="alert">{error}</p>}
    </form>
    <div className="actions">
      <Link className="button primary" to="/match/demo">Explore Demo <ArrowRight/></Link>
      <Link className="button outline-action" to={signup ? '/login' : '/signup'}>{signup ? 'Sign In' : 'Sign Up'}</Link>
    </div>
  </>
}

const pages = [
  { path: '/matches', title: 'Live Matches', body: <><p>Follow the live India vs Australia T20 demo, updated ball by ball.</p><Score/></> },
  { path: '/match/demo', title: 'India vs Australia', body: <><Score detail/><div className="samples"><Prediction/><Assistant/></div></> },
  { path: '/predictions', title: 'Predictions', body: <Prediction/> },
  { path: '/ask', title: 'Ask AI', body: <Assistant/> },
  { path: '/leaderboard', title: 'Leaderboard', body: <Community/> },
  { path: '/login', title: 'Sign In', body: <Account/> },
  { path: '/signup', title: 'Sign Up', body: <Account signup/> },
  { path: '*', title: 'Page not found', body: <Link className="button primary" to="/">Return Home</Link> },
]


export default function SecondaryPage() {
  const { pathname } = useLocation()
  const page = pages.find(({ path }) => matchPath(path, pathname))!
  useEffect(() => {
    document.title = page.title + ' | Krikbuzz Live'
  }, [page])
  return <div className="frame inner">
    <Link to="/" className="label">Krikbuzz Live / Preview</Link>
    <h1>{page.title}</h1>{page.body}
  </div>
}
