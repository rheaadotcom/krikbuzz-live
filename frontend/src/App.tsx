import { useEffect, useRef, useState } from 'react'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, CirclePlay, Menu, Sparkles, X } from 'lucide-react'
import { MotionConfig, motion } from 'framer-motion'
import Stadium from './scene/Stadium'
import Score from './Score'
import { Experience, Prediction, Assistant, Community } from './Experience'

const navigation = [
  ['/', 'Home'], ['/matches', 'Live Matches'], ['/predictions', 'Predictions'],
  ['/leaderboard', 'Leaderboard'], ['/ask', 'Ask AI'],
]

function Logo() {
  return <Link to="/" aria-label="Krikbuzz Live home" className="wordmark">
    <img src="/mark.svg" alt=""/><span>Krikbuzz <b>Live</b></span>
  </Link>
}

function Header() {
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLButtonElement>(null)
  return <header onKeyDown={event => {
    if (open && event.key === 'Escape') {
      setOpen(false)
      menu.current?.focus()
    }
  }} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }} onClick={event => {
    if ((event.target as Element).closest('a')) setOpen(false)
  }}>
    <div className="frame topbar">
      <Logo/>
      <button className="toggle" aria-label={open ? 'Close menu' : 'Open menu'} ref={menu}
        aria-expanded={open} aria-controls="site-links" onClick={() => setOpen(!open)}>
        {open ? <X/> : <Menu/>}
      </button>
      <nav id="site-links" data-open={open} aria-label="Main">
        {navigation.map(([path, label]) => <NavLink end key={path} to={path}>
          {path === '/ask' && <Sparkles size={16}/>} {label}
        </NavLink>)}
        <Link className="mobile-login" to="/login">Sign In</Link>
      </nav>
      <div className="flex items-center gap-7">
        <Link className="login" to="/login">Sign In</Link>
        <Link className="button primary compact" to="/match/demo">Enter Match <ArrowUpRight size={18}/></Link>
      </div>
    </div>
  </header>
}

function Home() {
  return <>
    <div className="hero">
      <Stadium/>
      <div className="frame hero-content">
        <motion.div className="copy" initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
          transition={{ duration: .65, ease: 'easeOut' }}>
          <p className="label">Every Ball. Every Moment. Live.</p>
          <h1>Don't Just Watch.<br/><em>Live the Game.</em></h1>
          <p className="intro">Every ball. Every prediction. Every heartbeat.<br/> Experience cricket like never before.</p>
          <div className="actions">
            <Link className="button primary" to="/match/demo">Enter Live Match <ArrowRight size={20}/></Link>
            <a className="button outline-action" href="#experience"><CirclePlay size={20}/> Explore Experience</a>
          </div>
        </motion.div>
        <Score/>
      </div>
    </div>
    <Experience/>
    <div className="closing"><div className="frame flex flex-wrap items-center justify-between gap-6">
      <h2>Ready for the chase?</h2>
      <Link to="/match/demo" className="button">Enter Live Match <ArrowRight/></Link>
    </div></div>
  </>
}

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

function Site() {
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    const title = pages.find(page => pathname === page.path)?.title ?? 'Every Ball. Every Moment. Live.'
    document.title = title + ' | Krikbuzz Live'
    if (!window.location.hash) {
      window.scrollTo(0, 0)
      main.current?.focus({ preventScroll: true })
    }
  }, [pathname])
  return <>
    <a className="skip" href="#main">Skip to content</a>
    <Header key={pathname}/>
    <main id="main" tabIndex={-1} ref={main}>
      <Routes>
        <Route path="/" element={<Home/>}/>
        {pages.map(({ path, title, body }) => <Route path={path} key={path} element={
          <div className="frame inner">
            <Link to="/" className="label">Krikbuzz Live / Preview</Link>
            <h1>{title}</h1>{body}
          </div>
        }/>)}
      </Routes>
    </main>
    <footer className="frame">
      <div className="flex flex-wrap justify-between items-center gap-7">
        <Logo/>
        <nav aria-label="Footer" className="flex flex-wrap gap-6">{navigation.map(([path, label]) =>
          <Link key={path} to={path}>{label}</Link>)}</nav>
      </div>
      <div className="flex flex-wrap justify-between gap-4">
        <p>© {new Date().getFullYear()} Krikbuzz Live</p>
        <p>Every Ball. Every Moment. Live.</p>
      </div>
    </footer>
  </>
}

export default function App() {
  return <BrowserRouter><MotionConfig reducedMotion="user"><Site/></MotionConfig></BrowserRouter>
}
