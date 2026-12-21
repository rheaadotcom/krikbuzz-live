import { useEffect } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link, matchPath, useLocation } from 'react-router-dom'
import Score from './Score'
import { Prediction, Assistant, Community } from './Previews'

function Account({ signup = false }: { signup?: boolean }) {
  return <>
    <p>Accounts are planned for a later phase. You can explore the simulated match without an account.</p>
    <div className="actions">
      <Link className="button primary" to="/match/demo">Explore Demo <ArrowRight/></Link>
      <Link className="button outline-action" to={signup ? '/login' : '/signup'}>{signup ? 'Sign In' : 'Sign Up'}</Link>
    </div>
  </>
}

const pages = [
  { path: '/matches', title: 'Live Matches', body: <><p>Live fixtures are coming in a later phase. Explore the simulated India vs Australia match.</p><Score/></> },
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
