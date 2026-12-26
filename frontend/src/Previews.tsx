import { useState } from 'react'
import { ArrowUpRight, Check, Sparkles } from 'lucide-react'
import { buckets, nextOver, previewReply, questions } from './centre/fanData'
import { useLiveMatch } from './live/useLiveMatch'

async function press(button: HTMLButtonElement) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const { animate } = await import('framer-motion/dom/mini')
  if (button.isConnected) animate(button, { transform: ['scale(.96)', 'scale(1)'] }, { duration: .18 })
}

export function Prediction() {
  const [pick, setPick] = useState<{ key: string; range: string }>()
  const { match, connection } = useLiveMatch()
  const over = match && nextOver(match)
  const key = [match?.runId, match?.inningsNumber, over].join('-')
  const choice = pick?.key === key ? pick.range : ''
  const team = match?.innings.at(-1)?.battingTeam
  const open = over !== null && connection === 'connected'
  return <article className="prediction">
    <p className="label">Prediction · Simulated demo</p>
    <h3>{over ? <>How many runs<br/>in over {over}?</> : 'Predict the next over'}</h3>
    <p>{match?.summary ?? 'Waiting for the simulator.'}</p>
    <div className="options">{buckets.map(range =>
      <button key={range} disabled={!open} aria-pressed={choice === range}
        onClick={event => {
          setPick({ key, range })
          void press(event.currentTarget)
        }}>{choice === range && <Check size={16} aria-hidden="true"/>}{range}</button>)}</div>
    <p role="status">{!open ? 'No over open for picks.' : choice ? 'Your pick for ' + team + ' is ' + choice + ' runs. Change it anytime.' : 'Choose a range to preview your pick.'}</p>
    <small>Practice picks stay on this screen.</small>
  </article>
}

export function Assistant() {
  const { match } = useLiveMatch()
  const [current, setCurrent] = useState(0)
  return <article className="assistant">
    <p className="label">Match AI · Simulated demo</p>
    <h3>Ask about the match</h3>
    <p>Explore answers from the latest simulator scorecard.</p>
    <div className="options">{questions.map((question, index) =>
      <button key={question} aria-pressed={current === index}
        onClick={event => {
          setCurrent(index)
          void press(event.currentTarget)
        }}>{question}<ArrowUpRight size={17}/></button>)}</div>
    <p className="answer flex gap-3" role="status"><Sparkles className="shrink-0" size={19}/>{match ? previewReply(questions[current], match).text : 'Waiting for the scorecard.'}</p>
  </article>
}


export function Community() {
  return <article className="community">
    <div>
      <p className="label">Community · Simulated demo</p>
      <h3>From the <em>stands.</em></h3>
      <p>Fan chat and prediction rankings are coming in a later phase.</p>
    </div>
    <table aria-label="Sample leaderboard and fan comments">
      <thead><tr><th>Rank</th><th>Fan</th><th>Points</th></tr></thead>
      <tbody>{[
        ['Asha', 'One big over could settle this.', 320],
        ['Ravi', 'I’m backing the bowlers here.', 290],
        ['Zoe', 'Who’s bowling the last over?', 260],
      ].map(([name, text, points], index) =>
        <tr key={name}><td>0{index+1}</td><td><strong>{name}</strong><p>{text}</p></td><td>{points}</td></tr>)}
      </tbody>
    </table>
  </article>
}

export default function Samples() {
  return <><div className="samples"><Prediction/><Assistant/></div><Community/></>
}
