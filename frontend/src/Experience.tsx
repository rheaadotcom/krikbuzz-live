import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Box, Headphones, MessagesSquare, Radio, RefreshCw, Sparkles, Target, Trophy } from 'lucide-react'
import { Link } from 'react-router-dom'

const Samples = lazy(() => import('./Previews'))

const features = [
  [Radio, 'Sub-second live scores'],
  [Box, 'Interactive 3D match view'],
  [Headphones, 'Ball-by-ball AI commentary'],
  [Target, 'Over predictions'],
  [Trophy, 'Live leaderboard'],
  [MessagesSquare, 'Real-time fan chat'],
  [Sparkles, 'Ask the Match AI'],
  [RefreshCw, 'Auto-reconnect and missed-ball recovery'],
] as const


function WagonWheel() {
  return <figure className="wheel">
    <svg viewBox="-228 -228 456 456" aria-label="Illustrative wagon wheel for a right-handed batter" role="img">
      <g stroke="currentColor" fill="none">
        <circle r="202" strokeWidth="5" strokeDasharray="1 5.41"/>
        <circle r="190" fill="var(--surface)"/>
        <circle r="147" opacity=".4" strokeDasharray="3 5"/>
        <rect x="-82" y="-112" width="164" height="224" rx="82" strokeDasharray="5 4"/>
        <path d="M0-190V190M-190 0H190M-134-134 134 134M-134 134 134-134" opacity=".38"/>
        <path fill="var(--raised)" d="M-10-30H10V30H-10z"/>
        <path d="M-13-24H13M-13 24H13M-7-30V30M7-30V30"/>
      </g>
      <g className="rays">
        {[
          [-137,-131],[-151,-115],[-90,-142],[-78,-173],[-52,-183],[-116,-52],[-186,-39],
          [-175,74],[-131,62],[-143,125],[65,179],[154,111],[136,83],[178,66],[72,26],
          [189,-18],[147,-43],[159,-104],[142,-126],[96,-164],[29,-188],[14,-133],
        ].map(([x,y]) => <g key={x} stroke={Math.hypot(x,y)>185?'var(--accent)':'var(--paper)'} strokeWidth="2">
          <path d={`M0 24L${x} ${y}`}/><circle cx={x} cy={y} r="3" fill="currentColor"/>
        </g>)}
        <circle cy="24" r="5" fill="var(--paper)"/>
      </g>
      <g fill="currentColor" fontSize="11" letterSpacing="2" textAnchor="middle">
        <text y="-216">STRAIGHT</text><text y="222">BEHIND</text>
        <text transform="rotate(-90)" y="-216">OFF SIDE</text>
        <text transform="rotate(90)" y="-216">LEG SIDE</text>
      </g>
    </svg>
    <figcaption>Shot map · Simulated demo</figcaption>
  </figure>
}

export function Experience() {
  const area = useRef<HTMLDivElement>(null)
  const [nearby, setNearby] = useState(false)
  useEffect(() => {
    const section = area.current!
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        observer.unobserve(entry.target)
        if (entry.target === section) setNearby(true)
        if (motion.matches || entry.target === section) continue
        void import('gsap').then(({ gsap }) => {
          if (entry.target.isConnected && !motion.matches) {
            gsap.from(entry.target, { y: 24, opacity: .55, duration: .55, clearProps: 'transform,opacity' })
          }
        })
      }
    })
    // Load previews after the critical hero render even when the user jumps to the footer.
    const timer = window.setTimeout(() => setNearby(true), 1100)
    observer.observe(section)
    section.querySelectorAll('h2,.rays').forEach(node => observer.observe(node))
    return () => {
      observer.disconnect()
      window.clearTimeout(timer)
    }
  }, [])
  return <div className="frame" id="experience" ref={area}>
    <section className="features">
      <div>
        <p className="label">Planned features</p>
        <h2>Inside the<br/><em>match centre.</em></h2>
        <ul>{features.map(([Icon, text]) => <li key={text}><Icon size={21}/>{text}</li>)}</ul>
      </div>
      <WagonWheel/>
    </section>
    <section className="how">
      <p className="label">How it works</p>
      <h2>Play the <em>demo.</em></h2>
      <ol className="steps">{[
        ['/match/demo', 'Check the chase', 'See the target and the last six balls.'],
        ['/predictions', 'Call the over', 'Pick a run range for India’s next full over.'],
        ['/ask', 'Ask about the match', 'Choose a question for a sample analysis.'],
      ].map(([path, title, body], index) => <li key={path}>
        <Link to={path}><b>0{index+1}</b>{title}<ArrowUpRight size={20}/></Link><p>{body}</p>
      </li>)}</ol>
      {nearby && <Suspense fallback={<p role="status">Loading previews…</p>}><Samples/></Suspense>}
    </section>
  </div>
}
