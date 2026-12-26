import { preload } from 'react-dom'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, CirclePlay, Menu, Sparkles, X } from 'lucide-react'
import Stadium from './scene/Stadium'
import Score from './Score'
import { Experience } from './Experience'
import { LiveMatchProvider } from './live/LiveMatchProvider'

const SecondaryPage = lazy(() => import('./SecondaryPage'))
const Centre = lazy(() => import('./centre/Centre'))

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
  const [signedIn] = useState(() => Boolean(localStorage.getItem('krikbuzz_token')))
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
      <button type="button" className="toggle" aria-label={open ? 'Close menu' : 'Open menu'} ref={menu}
        aria-expanded={open} aria-controls="site-links" onClick={() => setOpen(!open)}>
        {open ? <X/> : <Menu/>}
      </button>
      <nav id="site-links" data-open={open} aria-label="Main">
        {navigation.map(([path, label]) => <NavLink end key={path} to={path}>
          {path === '/matches' && <span className="live-dot" aria-hidden="true"/>}
          {path === '/ask' && <Sparkles size={16}/>} {label}
        </NavLink>)}
        <Link className="mobile-login" to={signedIn ? '/account' : '/login'}>{signedIn ? 'Your Account' : 'Sign In'}</Link>
      </nav>
      <div className="flex items-center gap-7">
        <Link className="login" to={signedIn ? '/account' : '/login'}>{signedIn ? 'Your Account' : 'Sign In'}</Link>
        <Link className="button primary compact" to="/match/demo">Enter Match <ArrowUpRight size={18}/></Link>
      </div>
    </div>
  </header>
}

function Home() {
  preload('/scene/ground.webp', { as: 'image', fetchPriority: 'high' })
  return <>
    <div className="hero">
      <Stadium/>
      <div className="frame hero-content">
        <div className="copy">
          <p className="label">Every Ball. Every Moment. Live.</p>
          <h1>Don't Just Watch.<br/><em>Live the Game.</em></h1>
          <p className="intro">Every ball. Every prediction. Every heartbeat.<br/> Experience cricket like never before.</p>
          <div className="actions">
            <Link className="button primary" to="/match/demo">Enter Live Match <ArrowRight size={20}/></Link>
            <a className="button outline-action" href="#experience"><CirclePlay size={20}/> Explore Experience</a>
          </div>
        </div>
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

function Site() {
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    if (pathname === '/') document.title = 'Every Ball. Every Moment. Live. | Krikbuzz Live'
    if (window.location.hash === '#experience') {
      document.getElementById('experience')?.scrollIntoView()
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' })
      main.current?.focus({ preventScroll: true })
    }
  }, [pathname])
  return <>
    <a className="skip" href="#main">Skip to content</a>
    <Header key={pathname}/>
    <main id="main" tabIndex={-1} ref={main}>
      <Suspense fallback={<div role="status" className="frame inner">Loading…</div>}>
      <Routes>
        <Route path="/" element={<Home/>}/>
        <Route path="/match/demo" element={<Centre key="match" />}/>
        <Route path="/predictions" element={<Centre key="predictions" initialSection="Predictions"/>}/>
        <Route path="/leaderboard" element={<Centre key="leaderboard" initialSection="Leaderboard"/>}/>
        <Route path="*" element={<SecondaryPage key={pathname}/>}/>
      </Routes>
      </Suspense>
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
  return <BrowserRouter><LiveMatchProvider><Site/></LiveMatchProvider></BrowserRouter>
}
