import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, Lock, MessagesSquare, Send, Sparkles, Target, Trophy } from 'lucide-react'
import { target, type Delivery } from './fixture'
import { buckets, chatHistory, demoResult, demoStandings, pastPicks, previewReply, questions, total } from './fanData'
import type { ChatMessage, Prediction, PredictionBucket, Reply } from './fanData'
import './fans.css'

interface FanProps {
  section: 'Predictions' | 'Leaderboard' | 'Fan chat' | 'Ask the Match'
  over: number
  deliveries: Delivery[]
}

function PredictionForm({ over, submitted, onPick }: {
  over: number
  submitted?: Prediction
  onPick: (pick: Prediction) => void
}) {
  const [choice, select] = useState<PredictionBucket>()
  return <>
    <h2>How many runs in <em>over {over}?</em></h2>
    <div className="fan-buckets" role="group" aria-label="Runs this over">
      {buckets.map(bucket => <button key={bucket} disabled={!!submitted} aria-pressed={choice === bucket}
        onClick={() => select(bucket)}>{bucket}{choice === bucket && <Check size={16}/>}</button>)}
    </div>
    <button className="button compact primary" disabled={!choice || !!submitted}
      onClick={() => choice && onPick({ over, bucket: choice })}>
      {submitted ? <><Lock size={16}/> Locked</> : 'Submit prediction'}
    </button>
    <p role="status">{submitted ? 'Submitted locally · ' + submitted.bucket + ' runs' : 'Each correct pick earns 10 points. Picks lock on submission.'}</p>
  </>
}

function Standings({ points }: { points: number }) {
  const ranked = demoStandings(points)
  const rank = (score: number) => ranked.findIndex(entry => entry.points === score) + 1
  return <div className="fan-panel">
    <div>
      <p className="fan-kicker"><Trophy/> Prediction leaderboard</p>
      <table aria-label="Demo fan standings">
        <thead><tr><th>Rank</th><th>Fan</th><th>Correct</th><th>Points</th></tr></thead>
        <tbody>{ranked.map(entry => <tr key={entry.name} aria-current={entry.current}>
          <td>#{rank(entry.points)}</td><th scope="row">{entry.name}</th><td>{entry.correct}</td><td>{entry.points}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <div>
      <h3>Your position</h3>
      <strong className="fan-position">#{rank(points)}</strong>
      <b>{points} points · {points / 10} correct</b>
      <p>Fixture standings with your demo picks. Tied scores share a rank.</p>
    </div>
  </div>
}

function Composer({ label, busy = false, send }: {
  label: string
  busy?: boolean
  send: (message: string) => boolean
}) {
  const [draft, setDraft] = useState('')
  return <form onSubmit={event => {
    event.preventDefault()
    if (!busy && draft.trim() && send(draft.trim())) setDraft('')
  }}>
    <input maxLength={240} value={draft} placeholder={label} aria-label={label}
      onChange={event => setDraft(event.target.value)}/>
    <button className="button compact primary" aria-label={'Send ' + label.toLowerCase()} disabled={busy || !draft.trim()}>
      <Send size={18}/>
    </button>
  </form>
}

function MessageLog({ children, active }: { children: React.ReactNode, active: boolean }) {
  const log = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (active && log.current) log.current.scrollTop = log.current.scrollHeight
  }, [active, children])
  return <div className="fan-log" role="log" aria-label="Conversation" ref={log} tabIndex={0}>{children}</div>
}

function Chat({ active }: { active: boolean }) {
  const [messages, update] = useState<ChatMessage[]>(chatHistory)
  const [notice, setNotice] = useState('')
  const lastSent = useRef(0)
  function send(text: string) {
    const now = Date.now()
    if (/(https?:\/\/|www\.)/i.test(text)) {
      setNotice('Links are blocked in demo chat. Remove the link and try again.')
      return false
    }
    if (now - lastSent.current < 3000) {
      setNotice('Please wait three seconds between messages.')
      return false
    }
    lastSent.current = now
    update(items => [...items, { id: String(now), author: 'You', text }])
    setNotice('')
    return true
  }
  return <div className="fan-panel">
    <div>
      <p className="fan-kicker"><MessagesSquare/> Fan chat · IND vs AUS</p>
      <MessageLog active={active}>
        {!messages.length && <p>Start the conversation about this match.</p>}
        {messages.map(message => <div key={message.id}><b>{message.author}</b>{message.text}</div>)}
      </MessageLog>
      <Composer label="Message the stands" send={send}/>
      <p role="status" className="fan-alert">{notice}</p>
    </div>
    <div>
      <h3>From the stands</h3>
      <p>Sample comments and local replies. Other fans can’t see your messages.</p>
      <p>Keep it friendly. Demo rules block web links and allow one message every three seconds.</p>
      <button className="fan-link" disabled={!messages.length} onClick={() => { update([]); setNotice('') }}>Clear local chat</button>
    </div>
  </div>
}

function Ask({ deliveries, active }: { deliveries: Delivery[], active: boolean }) {
  const [replies, update] = useState<Reply[]>([])
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  function ask(question: string) {
    setPending(question)
    setError('')
    previewReply(question, deliveries)
      .then(reply => update(items => [...items, reply]))
      .catch(() => setError('Couldn’t read the demo scorecard. Try again.'))
      .finally(() => setPending(''))
    return true
  }
  return <div className="fan-panel">
    <div>
      <p className="fan-kicker"><Sparkles/> Ask the Match · AI preview</p>
      <MessageLog active={active}>
        {!replies.length && !pending && <h2>Ask about <em>the chase.</em></h2>}
        {replies.map(({ question, text, source }, index) => <div key={index}>
          <b>{question}</b>{text}
          {source && <small><Check size={14}/> Demo scorecard · {source}</small>}
        </div>)}
        {pending && <div><b>{pending}</b>Checking the scorecard…</div>}
      </MessageLog>
      <Composer label="Ask a question" busy={!!pending} send={ask}/>
      <p role="alert" className="fan-alert">{error}</p>
    </div>
    <div>
      <h3>Suggested questions</h3>
      {questions.map(question => <button key={question} className="fan-link" disabled={!!pending}
        onClick={() => ask(question)}>{question}<ArrowUpRight size={17}/></button>)}
      <p>Preview answers use the demo scorecard at the time you ask. No AI service is connected.</p>
    </div>
  </div>
}

export default function Fans({ section, over, deliveries }: FanProps) {
  const [picks, setPicks] = useState<Prediction[]>(pastPicks)
  const history = picks.map(pick => demoResult(pick, deliveries, over))
  const points = history.reduce((sum, row) => sum + row.points, 0)
  return <>
    <div hidden={section !== 'Predictions'}>
      <div className="fan-panel">
        <div>
          <p className="fan-kicker"><Target/> Predict the next over</p>
          {over > 20 || total(deliveries) >= target
            ? <h2>Predictions <em>closed</em></h2>
            : <PredictionForm key={over} over={over} submitted={picks.find(pick => pick.over === over)}
                onPick={pick => setPicks([pick, ...picks])}/>}
          <p>Local demo only. Picks reset on replay or refresh.</p>
        </div>
        <div>
          <h3>Pick history <em>· {points} pts</em></h3>
          <table aria-label="Prediction history">
            <thead><tr><th>Over</th><th>Pick</th><th>Result</th><th>Pts</th></tr></thead>
            <tbody>{history.map(row => <tr key={row.over}>
              <td>{row.over}</td><td>{row.bucket}</td><td>{row.result}</td><td>{row.points ? '+10' : '—'}</td>
            </tr>)}</tbody>
          </table>
          <p>Overs 14–16 are sample picks.</p>
        </div>
      </div>
    </div>
    {section === 'Leaderboard' && <Standings points={points}/>}
    <div hidden={section !== 'Fan chat'}><Chat active={section === 'Fan chat'}/></div>
    <div hidden={section !== 'Ask the Match'}><Ask deliveries={deliveries} active={section === 'Ask the Match'}/></div>
  </>
}
