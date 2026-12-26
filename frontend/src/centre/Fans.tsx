import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, Copy, Lock, MessagesSquare, Send, Sparkles, Target, Trophy } from 'lucide-react'
import type { LiveMatch } from '../live/types'
import { createMatchClient, type MatchInsight, type Ranking } from '../live/contract'
import { buckets, chatHistory, demoResult, nextOver, questions } from './fanData'
import type { ChatMessage, Prediction, PredictionBucket, Reply } from './fanData'
import './fans.css'

interface FanProps {
  section: 'Predictions' | 'Leaderboard' | 'Fan chat' | 'Ask the Match' | 'Match Intelligence'
  match: LiveMatch
  connected: boolean
}

function PredictionForm({ over, submitted, onPick }: {
  over: number
  submitted?: Prediction
  onPick: (bucket: PredictionBucket) => void
}) {
  const [choice, select] = useState<PredictionBucket>()
  return <>
    <h2>How many runs in <em>over {over}?</em></h2>
    <div className="fan-buckets" role="group" aria-label="Runs this over">
      {buckets.map(bucket => <button key={bucket} disabled={!!submitted} aria-pressed={choice === bucket}
        onClick={() => select(bucket)}>{bucket}{choice === bucket && <Check size={16}/>}</button>)}
    </div>
    <button className="button compact primary" disabled={!choice || !!submitted}
      onClick={() => choice && onPick(choice)}>
      {submitted ? <><Lock size={16}/> Locked</> : 'Submit prediction'}
    </button>
    <p role="status">{submitted ? 'Submitted locally · ' + submitted.bucket + ' runs' : 'Each correct pick earns 10 points. Picks lock on submission.'}</p>
  </>
}

function Standings({ points, matchId }: { points: number; matchId: string }) {
  const [ranked, setRanked] = useState<Ranking[]>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const client = createMatchClient(import.meta.env.VITE_API_BASE_URL || window.location.origin)
    client.match(matchId).leaderboard(controller.signal)
      .then(({ data }) => { if (!controller.signal.aborted) setRanked(data) })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [matchId])
  return <div className="fan-panel">
    <div>
      <p className="fan-kicker"><Trophy/> Prediction leaderboard</p>
      {ranked?.length ? <table aria-label="Simulator standings">
        <thead><tr><th>Rank</th><th>Fan</th><th>Correct</th><th>Points</th></tr></thead>
        <tbody>{ranked.map(entry => <tr key={entry.rank}>
          <td>#{entry.rank}</td><th scope="row">{entry.name}</th><td>{entry.correct}</td><td>{entry.points}</td>
        </tr>)}</tbody>
      </table> : <p role="status">{failed ? 'Standings unavailable.' : ranked ? 'No entries this match.' : 'Loading standings…'}</p>}
    </div>
    <div>
      <h3>Your practice score</h3>
      <strong className="fan-position">{points}</strong>
      <b>{points / 10} correct</b>
      <p>Practice picks stay on this device. The leaderboard shows entries submitted to the simulator.</p>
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

function Intelligence({ match, active }: { match: LiveMatch, active: boolean }) {
  const [insight, setInsight] = useState<MatchInsight>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    createMatchClient(import.meta.env.VITE_API_BASE_URL || window.location.origin)
      .match(match.id).insights(controller.signal)
      .then(({ data }) => { if (!controller.signal.aborted) { setInsight(data); setFailed(false) } })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [active, match.id, match.runId, match.revision])
  return <div className="fan-panel ai-insight">
    <div>
      <p className="fan-kicker"><Sparkles/> Match intelligence</p>
      {failed ? <p role="alert">Match intelligence is temporarily unavailable.</p>
        : !insight ? <p role="status">Calculating the latest match situation…</p>
          : <>
            <h2>{insight.momentum === 'Even' ? 'Match <em>balanced</em>' : `${insight.momentum} <em>advantage</em>`}</h2>
            <p>{insight.summary}</p>
            <small>Revision {insight.revision} · {insight.provider} · {insight.model}</small>
          </>}
    </div>
    <div>
      <h3>Key players</h3>
      {insight?.topBatters.map(player =>
        <p key={player.name}><strong>{player.name}</strong> · {player.runs} runs ({player.balls} balls)</p>)}
      {insight?.topWicketTaker
        ? <p><strong>{insight.topWicketTaker.name}</strong> · {insight.topWicketTaker.wickets} wickets</p>
        : <p>No wicket taker in the current innings.</p>}
      {!!insight?.keyEvents.length && <>
        <h3>Key events</h3>
        {insight.keyEvents.map(event => <p key={event}>{event}</p>)}
      </>}
    </div>
  </div>
}

function Ask({ match, active }: { match: LiveMatch, active: boolean }) {
  const [replies, update] = useState<Array<Reply & { revision?: number }>>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [lastQuestion, setLastQuestion] = useState('')
  async function ask(question: string) {
    if (busy) return false
    setBusy(true)
    setError('')
    setLastQuestion(question)
    const token = localStorage.getItem('krikbuzz_token') ?? undefined
    if (!token) {
      setError('Sign in to ask the match. The match score remains available without AI.')
      setBusy(false)
      return false
    }
    try {
      const response = await createMatchClient(
        import.meta.env.VITE_API_BASE_URL || window.location.origin,
        fetch,
        token,
      ).match(match.id).ask(question)
      update(items => [...items, {
        question,
        text: response.data.answer,
        source: `${response.data.source} · revision ${response.data.revision}`,
        revision: response.data.revision,
      }])
      return true
    } catch {
      setError('The match analyst could not answer right now. Try again.')
      return false
    } finally {
      setBusy(false)
    }
  }
  async function copy(text: string) {
    try { await navigator.clipboard?.writeText(text) } catch { /* Clipboard is optional. */ }
  }
  return <div className="fan-panel">
    <div>
      <p className="fan-kicker"><Sparkles/> Ask the Match · AI analyst</p>
      <MessageLog active={active}>
        {!replies.length && <h2>Ask about <em>the match.</em></h2>}
        {replies.map(({ question, text, source }, index) => <div key={index}>
          <b>You</b>{question}
          <b>Match analyst</b>{text}
          {source && <small><Check size={14}/> {source}</small>}
          <button className="fan-link" onClick={() => copy(text)} aria-label="Copy assistant response">
            Copy response <Copy size={16}/>
          </button>
        </div>)}
        {busy && <div role="status"><b>Match analyst</b>Thinking about the latest committed score…</div>}
      </MessageLog>
      <Composer label="Ask a question" busy={busy} send={message => { void ask(message); return true }}/>
      {error && <p className="fan-alert" role="alert">{error}</p>}
      {!!error && lastQuestion && <button className="fan-link" disabled={busy}
        onClick={() => void ask(lastQuestion)}>Retry last question <ArrowUpRight size={16}/></button>}
      <button className="fan-link" disabled={!replies.length} onClick={() => { update([]); setError('') }}>Clear conversation</button>
    </div>
    <div>
      <h3>Suggested questions</h3>
      {questions.map(question => <button key={question} className="fan-link"
        onClick={() => ask(question)}>{question}<ArrowUpRight size={17}/></button>)}
      <p>Preview answers use the demo scorecard at the time you ask. No AI service is connected.</p>
    </div>
  </div>
}

export default function Fans({ section, match, connected }: FanProps) {
  const [picks, setPicks] = useState<Prediction[]>([])
  const over = nextOver(match)
  const innings = match.inningsNumber
  const history = picks.map(pick => demoResult(pick, match))
  const points = history.reduce((sum, row) => sum + row.points, 0)
  return <>
    <div hidden={section !== 'Predictions'}>
      <div className="fan-panel">
        <div>
          <p className="fan-kicker"><Target/> Predict the next over</p>
          {!connected ? <p>Reconnect to make a practice pick.</p> : over === null
            ? <h2>Predictions <em>closed</em></h2>
            : <PredictionForm key={innings + '-' + over} over={over}
                submitted={picks.find(pick => pick.innings === innings && pick.over === over)}
                onPick={bucket => setPicks([{ bucket, innings, over }, ...picks])}/>}
          <p>Local practice only. Picks reset at the next match or on refresh.</p>
        </div>
        <div>
          <h3>Pick history <em>· {points} pts</em></h3>
          <table aria-label="Prediction history">
            <thead><tr><th>Over</th><th>Pick</th><th>Result</th><th>Pts</th></tr></thead>
            <tbody>{history.map(row => <tr key={row.innings + '-' + row.over}>
              <td>{match.innings[row.innings - 1].battingTeam} {row.over}</td><td>{row.bucket}</td><td>{row.result}</td><td>{row.points ? '+10' : '—'}</td>
            </tr>)}</tbody>
          </table>
          {!history.length && <p>No picks yet.</p>}
        </div>
      </div>
    </div>
    {section === 'Leaderboard' && <Standings key={innings + '-' + over} points={points} matchId={match.id}/>}
    <div hidden={section !== 'Fan chat'}><Chat active={section === 'Fan chat'}/></div>
    <div hidden={section !== 'Ask the Match'}><Ask match={match} active={section === 'Ask the Match'}/></div>
    <div hidden={section !== 'Match Intelligence'}>
      <Intelligence match={match} active={section === 'Match Intelligence'}/>
    </div>
  </>
}
