import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, LogOut, RefreshCw, ShieldCheck, Trophy } from 'lucide-react'
import { Link, matchPath, useLocation, useNavigate } from 'react-router-dom'
import Score from './Score'
import { Assistant } from './Previews'
import { createMatchClient, MatchApiError, type CurrentFan, type FanStats } from './live/contract'

const apiOrigin = import.meta.env.VITE_API_BASE_URL || window.location.origin

function Account({ signup = false }: { signup?: boolean }) {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const client = createMatchClient(apiOrigin)
      const response = signup
        ? await client.signup({ name, email, password })
        : await client.login({ email, password })
      localStorage.setItem('krikbuzz_token', response.data.token)
      navigate('/account')
    } catch (reason) {
      const apiError = reason instanceof MatchApiError ? reason : null
      if (apiError?.status === 409) setError('An account already uses that email. Try signing in instead.')
      else if (apiError?.status === 401) setError('Sign in failed. Check your email and password.')
      else setError(signup
        ? 'Account creation is temporarily unavailable. Please try again.'
        : 'Sign in is temporarily unavailable. Please check your connection and retry.')
    } finally {
      setBusy(false)
    }
  }
  return <section className="account-shell">
    <div className="account-intro">
      <p className="label">{signup ? 'Join the stands' : 'Your matchday account'}</p>
      <h2>{signup ? <>Make every pick <em>count.</em></> : <>Back to the <em>game.</em></>}</h2>
      <p>{signup
        ? 'Save predictions, follow your leaderboard position and join the live match chat.'
        : 'Sign in to save your predictions, see your stats and talk cricket with the crowd.'}</p>
    </div>
    <form className="account-form" onSubmit={event => void submit(event)}>
      {signup && <label htmlFor="account-name">Display name<input id="account-name" autoComplete="name"
        value={name} minLength={1} maxLength={64} required onChange={event => setName(event.target.value)}/></label>}
      <label htmlFor="account-email">Email<input id="account-email" type="email" autoComplete="email"
        value={email} maxLength={254} required onChange={event => setEmail(event.target.value)}/></label>
      <label htmlFor="account-password">Password<input id="account-password" type="password"
        autoComplete={signup ? 'new-password' : 'current-password'} value={password}
        minLength={8} maxLength={72} required onChange={event => setPassword(event.target.value)}/></label>
      {error && <p className="account-error" role="alert">{error}</p>}
      <button className="button primary account-submit" disabled={busy}>
        {busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}<ArrowRight size={18}/>
      </button>
      <p className="account-privacy"><ShieldCheck size={16}/> Your account protects predictions and chat access.</p>
    </form>
    <div className="account-alternate">
      <span>{signup ? 'Already a fan?' : 'New to the stands?'}</span>
      <Link to={signup ? '/login' : '/signup'}>{signup ? 'Sign in' : 'Create an account'} <ArrowRight size={15}/></Link>
      <Link to="/match/demo">Explore the live match</Link>
    </div>
  </section>
}

function Profile() {
  const navigate = useNavigate()
  const [hasToken] = useState(() => Boolean(localStorage.getItem('krikbuzz_token')))
  const [profile, setProfile] = useState<CurrentFan | null>(null)
  const [stats, setStats] = useState<FanStats | null>(null)
  const [loading, setLoading] = useState(hasToken)
  const [error, setError] = useState(hasToken ? '' : 'Sign in to open your fan account.')
  const [signingOut, setSigningOut] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!hasToken) return
    const token = localStorage.getItem('krikbuzz_token')
    if (!token) return
    const controller = new AbortController()
    const client = createMatchClient(apiOrigin, fetch, token)
    void Promise.all([client.me(controller.signal), client.meStats(controller.signal)])
      .then(([me, currentStats]) => {
        if (controller.signal.aborted) return
        setProfile(me.data)
        setStats(currentStats.data)
      })
      .catch(reason => {
        if (controller.signal.aborted) return
        if (reason instanceof MatchApiError && reason.status === 401) {
          localStorage.removeItem('krikbuzz_token')
          setError('Your session expired. Sign in again to see your account.')
        } else {
          setError('Your account details are temporarily unavailable.')
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [attempt, hasToken])

  async function signout() {
    const token = localStorage.getItem('krikbuzz_token')
    setSigningOut(true)
    if (token) {
      try { await createMatchClient(apiOrigin, fetch, token).signout() } catch { /* Clear local credentials regardless. */ }
    }
    localStorage.removeItem('krikbuzz_token')
    navigate('/login')
  }

  if (loading) return <section className="account-profile account-state" role="status">
    <RefreshCw className="account-spin"/><p>Loading your fan account…</p>
  </section>
  if (!profile) return <section className="account-profile account-state">
    <h2>Account unavailable</h2>
    {error && <p role="alert">{error}</p>}
    <div className="account-actions">
      <Link className="button primary" to="/login">Sign in</Link>
      {hasToken && <button className="button outline-action" onClick={() => {
        setLoading(true)
        setError('')
        setAttempt(value => value + 1)
      }}>Retry</button>}
    </div>
  </section>
  const score = stats ?? profile.stats
  const metrics = [
    { label: 'Points', value: score.points },
    { label: 'Global rank', value: score.rank == null ? '—' : `#${score.rank}` },
    { label: 'Correct picks', value: score.correct },
    { label: 'Settled', value: score.settled },
    { label: 'Accuracy', value: `${score.accuracy}%` },
    { label: 'Streak', value: score.streak },
  ]
  return <section className="account-profile">
    <div className="profile-heading">
      <div className="profile-avatar" aria-hidden="true">{profile.avatarInitials}</div>
      <div className="profile-identity">
        <p className="label">Krikbuzz fan account</p>
        <h2>{profile.user.name}</h2>
        <p>{profile.user.email}</p>
      </div>
      <button className="button outline-action account-signout" disabled={signingOut} onClick={() => void signout()}>
        <LogOut size={17}/>{signingOut ? 'Signing out…' : 'Sign out'}
      </button>
    </div>
    <div className="profile-stats">
      <div className="profile-stats-heading"><h3>Your season so far</h3><span><Trophy size={17}/> Prediction record</span></div>
      <dl>{metrics.map(metric => <div key={metric.label}>
        <dt>{metric.label}</dt><dd>{metric.value}</dd>
      </div>)}</dl>
    </div>
    <div className="profile-shortcuts">
      <Link to="/match/demo" className="button primary">Back to live match <ArrowRight size={17}/></Link>
      <Link to="/leaderboard" className="button outline-action">View leaderboard <Trophy size={17}/></Link>
    </div>
  </section>
}

const pages = [
  { path: '/matches', title: 'Live Matches', body: <><p>Follow the live India vs Australia T20 demo, updated ball by ball.</p><Score/></> },
  { path: '/ask', title: 'Ask AI', body: <Assistant/> },
  { path: '/login', title: 'Sign In', body: <Account/> },
  { path: '/signup', title: 'Sign Up', body: <Account signup/> },
  { path: '/account', title: 'Your Account', body: <Profile/> },
  { path: '*', title: 'Page not found', body: <Link className="button primary" to="/">Return Home</Link> },
]

export default function SecondaryPage() {
  const { pathname } = useLocation()
  const page = pages.find(({ path }) => matchPath(path, pathname))!
  useEffect(() => {
    document.title = page.title + ' | Krikbuzz Live'
  }, [page])
  return <div className="frame inner">
    <Link to="/" className="label">Krikbuzz Live / Live match platform</Link>
    <h1>{page.title}</h1>{page.body}
  </div>
}
