import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowUpRight, Box, Headphones, MessagesSquare, Radio, RefreshCw, Sparkles, Target, Trophy } from 'lucide-react'
import { Link } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { demo, questions } from './demo'

gsap.registerPlugin(ScrollTrigger)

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

export function Prediction() {
  const [choice, setChoice] = useState('')
  return <article>
    <p className="label">Prediction · Simulated demo</p>
    <h3>How many runs in over 18?</h3>
    <p>IND {demo.india.score} ({demo.india.overs} ov) · {demo.summary}</p>
    <div className="options">{['0–5', '6–9', '10–14', '15+'].map(range =>
      <motion.button key={range} aria-pressed={choice === range} whileTap={{ scale: .96 }}
        onClick={() => setChoice(range)}>{range}</motion.button>)}</div>
    <p role="status">{choice ? 'Your pick for India is ' + choice + ' runs. Change it anytime.' : 'Choose a range to preview your pick.'}</p>
    <small>Demo picks stay on this screen. Scoring is planned.</small>
  </article>
}

export function Assistant() {
  const [current, setCurrent] = useState(0)
  return <article>
    <p className="label">Match AI · Simulated demo</p>
    <h3>Ask about the chase</h3>
    <p>Explore sample answers written for this demo. Live AI is planned.</p>
    <div className="options">{questions.map(([question], index) =>
      <motion.button key={question} aria-pressed={current === index} whileTap={{ scale: .98 }}
        onClick={() => setCurrent(index)}>{question}</motion.button>)}</div>
    <p className="flex gap-3" role="status"><Sparkles className="shrink-0" size={19}/>{questions[current][1]}</p>
  </article>
}

export function Community() {
  return <article className="community">
    <div>
      <p className="label">Community · Simulated demo</p>
      <h3>From the stands</h3>
      <p>Fan chat and prediction rankings are coming in a later phase.</p>
    </div>
    <ol aria-label="Sample leaderboard and fan comments">
      {[
        ['Asha', 'One big over could settle this.', 320],
        ['Ravi', 'I’m backing the bowlers here.', 290],
        ['Zoe', 'Who’s bowling the last over?', 260],
      ].map(([name, text, points], index) =>
        <li key={name}><b>0{index+1}</b><div><strong>{name}</strong><p>{text}</p></div><span>{points} pts</span></li>)}
    </ol>
  </article>
}

export function Experience() {
  const area = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference)', () => {
      area.current?.querySelectorAll('h2').forEach(heading => {
        gsap.from(heading, { y: 30, opacity: .3, duration: .7, ease: 'power2.out',
          scrollTrigger: { trigger: heading, start: 'top 95%', once: true } })
      })
    })
    return () => media.revert()
  }, [])
  return <div className="frame" id="experience" ref={area}>
    <section className="features">
      <div>
        <p className="label">Planned features</p>
        <h2>Inside the<br/><em>match centre.</em></h2>
      </div>
      <ul>{features.map(([Icon, text]) => <li key={text}><Icon size={21}/>{text}</li>)}</ul>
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
      <div className="samples"><Prediction/><Assistant/></div>
      <Community/>
    </section>
  </div>
}
