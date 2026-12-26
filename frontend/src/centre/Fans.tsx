import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowUpRight, Check, Copy, Lock, MessageCircle, MessagesSquare, Send, Sparkles, Target, Trophy,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import type { LiveMatch } from '../live/types'
import {
  createMatchClient, MatchApiError, type ChatMessage, type MatchInsight, type PageResult,
  type PredictionHistoryItem, type PredictionWindow, type Ranking,
} from '../live/contract'
import { useLiveMatch } from '../live/useLiveMatch'
import { buckets, questions } from './fanData'
import type { PredictionBucket, Reply } from './fanData'
import './fans.css'

interface FanProps {
  section: 'Predictions' | 'Leaderboard' | 'Fan chat' | 'Ask the Match' | 'Match Intelligence'
  match: LiveMatch
  connected: boolean
}

const apiOrigin = import.meta.env.VITE_API_BASE_URL || window.location.origin
const authToken = () => localStorage.getItem('krikbuzz_token') ?? undefined
const clientFor = (token?: string) => createMatchClient(apiOrigin, fetch, token)

function Pagination({ page, pages, onChange }: { page: number; pages: number; onChange: (page: number) => void }) {
  if (pages <= 1) return null
  return <nav className="fan-pagination" aria-label="Pagination">
    <button className="fan-link" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</button>
    <span>Page {page} of {pages}</span>
    <button className="fan-link" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</button>
  </nav>
}

function PredictionPanel({ match, active, connected }: { match: LiveMatch; active: boolean; connected: boolean }) {
  const { events } = useLiveMatch()
  const [token, setToken] = useState(authToken)
  const [windowData, setWindowData] = useState<PredictionWindow | null>(null)
  const [windowFetchedAt, setWindowFetchedAt] = useState(0)
  const [clock, setClock] = useState(0)
  const [history, setHistory] = useState<PageResult<PredictionHistoryItem> | null>(null)
  const [page, setPage] = useState(1)
  const [choice, setChoice] = useState<PredictionBucket | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refresh, setRefresh] = useState(0)
  const windowEventId = events?.filter(event => event.type === 'prediction:window').at(-1)?.id
  const settledEventId = events?.filter(event => event.type === 'prediction:settled').at(-1)?.id

  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    const client = clientFor(token)
    void client.match(match.id).predictionWindow(controller.signal).then(({ data }) => {
      if (controller.signal.aborted) return
      setWindowData(data)
      setWindowFetchedAt(Date.now())
    }).catch(() => {
      if (!controller.signal.aborted) setError('Prediction window is unavailable. Try refreshing.')
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    if (token) {
      void client.match(match.id).predictionHistory(page, 10, controller.signal).then(({ data }) => {
        if (!controller.signal.aborted) setHistory({
          ...data, pages: data.pages ?? data.totalPages ?? Math.ceil(data.total / data.limit),
        })
      }).catch((reason: unknown) => {
        if (controller.signal.aborted) return
        if (reason instanceof MatchApiError && reason.status === 401) {
          localStorage.removeItem('krikbuzz_token')
          setToken(undefined)
        }
        setError(reason instanceof MatchApiError && reason.status === 403
          ? 'Prediction history is available to signed-in fans.'
          : 'Your prediction history could not be loaded.')
      })
    }
    return () => controller.abort()
  }, [active, match.id, page, refresh, settledEventId, token, windowEventId])

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const realtimeWindow = events?.filter(event => event.type === 'prediction:window').at(-1)
  const useRealtimeWindow = realtimeWindow?.type === 'prediction:window' && realtimeWindow.id > windowFetchedAt
  const currentWindow = useRealtimeWindow && realtimeWindow?.type === 'prediction:window'
    ? realtimeWindow.data : windowData
  const windowReceivedAt = useRealtimeWindow ? Number(realtimeWindow.id) : windowFetchedAt
  const remaining = currentWindow && clock
    ? Math.max(0, currentWindow.secondsLeft - Math.floor((clock - windowReceivedAt) / 1000))
    : currentWindow?.secondsLeft ?? 0
  const over = currentWindow?.over ?? currentWindow?.eligibleOver
  const locked = !currentWindow || currentWindow.locked || remaining === 0 || !connected
  const ownHistory = token ? history : null
  const points = ownHistory?.items.reduce((sum, item) => sum + (item.result?.points ?? 0), 0) ?? 0
  const submitted = ownHistory?.items.some(item => item.over === over && item.innings === currentWindow?.innings)

  async function submitPrediction() {
    if (!token) {
      setError('Sign in to save a prediction and earn leaderboard points.')
      return
    }
    if (!choice || over == null || busy || locked) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { data } = await clientFor(token).match(match.id).predict({ over, bucket: choice })
      setNotice(data.status === 'locked' ? 'Your pick is locked in.' : 'Prediction submitted and saved.')
      setChoice(null)
      setWindowData(current => current ? { ...current, locked: true } : current)
      setRefresh(value => value + 1)
    } catch (reason) {
      if (reason instanceof MatchApiError && (reason.status === 401 || reason.status === 403)) {
        setError('Please sign in again to submit your prediction.')
        if (reason.status === 401) {
          localStorage.removeItem('krikbuzz_token')
          setToken(undefined)
        }
      } else if (reason instanceof MatchApiError && reason.status === 409) {
        setError('That over has started. The prediction window has closed.')
        setRefresh(value => value + 1)
      } else {
        setError('Could not submit your prediction. Check your connection and retry.')
      }
    } finally {
      setBusy(false)
    }
  }

  return <section className="fan-panel predictions-panel" aria-label="Match predictions">
    <div>
      <p className="fan-kicker"><Target/> Next-over prediction</p>
      {loading && !currentWindow && <p role="status">Checking the live prediction window…</p>}
      {error && <p className="fan-alert" role="alert">{error}</p>}
      {!connected && <p className="fan-offline" role="status">Live connection offline. Predictions are paused.</p>}
      {!currentWindow ? <div className="fan-state">
        <h2>Prediction window <em>offline</em></h2>
        <p>We could not confirm the next eligible over.</p>
        {!loading && <button className="fan-link" onClick={() => {
          setError('')
          setLoading(true)
          setRefresh(value => value + 1)
        }}>Retry window <ArrowUpRight size={16}/></button>}
      </div> : currentWindow.locked || over == null
        ? <><h2>Predictions <em>closed</em></h2><p>This match has no open over to predict right now.</p></>
        : <div className="prediction-window">
          <div className="prediction-window-title">
            <div><span className="fan-kicker">Innings {currentWindow?.innings}</span>
              <h2>Runs in <em>over {over}</em>?</h2></div>
            <span className="fan-countdown" aria-label={`${remaining} seconds left`}>
              {remaining > 0 ? `${remaining}s` : <Lock size={16}/>}
            </span>
          </div>
          <div className="fan-buckets" role="group" aria-label="Predicted runs">
            {(currentWindow?.options?.length ? currentWindow.options : buckets).map(bucket =>
              <button key={bucket} disabled={locked || !!submitted || busy} aria-pressed={choice === bucket}
                onClick={() => { setChoice(bucket); setError('') }}>
                {bucket}{choice === bucket && <Check size={16}/>}
              </button>)}
          </div>
          {submitted ? <p className="fan-submitted"><Lock size={15}/> Pick submitted for this over.</p> :
            <button className="button compact primary" disabled={!choice || locked || busy} onClick={() => void submitPrediction()}>
              {busy ? 'Saving…' : locked ? <><Lock size={16}/> Window closed</> : 'Submit prediction'}
            </button>}
          <p role="status" className="fan-feedback">{notice || (remaining > 0
            ? `Window closes in ${remaining} seconds · Correct picks earn points.` : 'Waiting for the next prediction window.')}</p>
        </div>}
      {!token && <p><Link className="fan-inline-link" to="/login">Sign in</Link> to save picks, earn points and build your record.</p>}
    </div>
    <div>
      <h3>Your pick history <em>· {points} pts</em></h3>
      {!token ? <p>Sign in to see predictions saved to your account.</p>
        : !ownHistory ? <p role="status">Loading your saved picks…</p>
          : !ownHistory.items.length ? <p>No saved predictions yet. Make your first pick while the window is open.</p>
            : <div className="fan-table-scroll"><table aria-label="Prediction history">
              <thead><tr><th>Over</th><th>Your pick</th><th>Result</th><th>Pts</th></tr></thead>
              <tbody>{ownHistory.items.map(item => <tr key={item.id}>
                <td>{item.innings ? `${item.innings}.` : ''}{item.over}</td>
                <td>{item.bucket}</td>
                <td>{item.result?.actualRuns == null ? item.status : `${item.result.actualRuns} runs`}</td>
                <td>{item.result?.points ?? '—'}</td>
              </tr>)}</tbody>
            </table></div>}
      {ownHistory && <Pagination page={ownHistory.page} pages={ownHistory.pages ?? 1} onChange={setPage}/>}
      {!ownHistory && token && !error && <p className="fan-muted">Your predictions remain linked to your account.</p>}
    </div>
  </section>
}

function Standings({ matchId, active }: { matchId: string; active: boolean }) {
  const { events } = useLiveMatch()
  const [scope, setScope] = useState<'match' | 'global'>('match')
  const [ranked, setRanked] = useState<Ranking[] | null>(null)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const rankingEventId = events?.filter(event => event.type === 'leaderboard:updated' || event.type === 'prediction:settled')
    .at(-1)?.id
  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    const request = scope === 'match'
      ? clientFor().match(matchId).leaderboard(controller.signal).then(({ data }) => {
        if (!controller.signal.aborted) { setRanked(data); setPages(1); setFailed(false) }
      })
      : clientFor().globalLeaderboard(page, 20, controller.signal).then(({ data }) => {
        if (controller.signal.aborted) return
        setFailed(false)
        if (Array.isArray(data)) {
          setRanked(data.slice((page - 1) * 20, page * 20))
          setPages(Math.max(1, Math.ceil(data.length / 20)))
        } else {
          setRanked(data.items)
          setPages(data.pages ?? data.totalPages ?? Math.max(1, Math.ceil(data.total / data.limit)))
        }
      })
    void request.catch(() => { if (!controller.signal.aborted) setFailed(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [active, matchId, page, rankingEventId, refresh, scope])

  const top = ranked?.slice(0, 3) ?? []
  return <section className="fan-panel leaderboard-panel">
    <div>
      <p className="fan-kicker"><Trophy/> Fan leaderboard</p>
      <div className="fan-filter" role="group" aria-label="Leaderboard type">
        <button aria-pressed={scope === 'match'} onClick={() => { setLoading(true); setScope('match'); setPage(1) }}>This match</button>
        <button aria-pressed={scope === 'global'} onClick={() => { setLoading(true); setScope('global'); setPage(1) }}>Global</button>
      </div>
      {loading && <p role="status">Updating the standings…</p>}
      {!loading && failed && <div className="fan-state"><p role="alert">Leaderboard unavailable right now.</p>
        <button className="fan-link" onClick={() => { setLoading(true); setRefresh(value => value + 1) }}>Retry <ArrowUpRight size={16}/></button></div>}
      {!failed && ranked && !ranked.length && <p>No settled predictions yet. The standings will update as picks are scored.</p>}
      {!!top.length && <ol className="fan-podium" aria-label="Top three fans">
        {top.map(entry => <li key={entry.id ?? entry.rank}>
          <span className="podium-rank">#{entry.rank}</span>
          <span className="podium-name">{entry.name}</span>
          <strong>{entry.points}<small> pts</small></strong>
        </li>)}
      </ol>}
    </div>
    <div>
      <h3>{scope === 'match' ? 'Match' : 'Global'} rankings</h3>
      {ranked?.length ? <div className="fan-table-scroll">
        <table aria-label={`${scope} leaderboard`}>
          <thead><tr><th>Rank</th><th>Fan</th><th>Correct</th><th>Accuracy</th><th>Streak</th><th>Points</th></tr></thead>
          <tbody>{ranked.map(entry => <tr key={entry.id ?? entry.rank} className={entry.rank <= 3 ? 'fan-top-row' : undefined}>
            <td>#{entry.rank}</td><th scope="row">{entry.name}</th><td>{entry.correct}/{entry.settled ?? 0}</td>
            <td>{entry.accuracy ?? 0}%</td><td>{entry.streak ?? 0}</td><td>{entry.points}</td>
          </tr>)}</tbody>
        </table>
      </div> : !loading && !failed && <p>Standings appear after the first prediction is settled.</p>}
      {scope === 'global' && <Pagination page={page} pages={pages} onChange={value => {
        setLoading(true)
        setPage(value)
      }}/>}
      <p>Rankings reflect settled, approved predictions.</p>
    </div>
  </section>
}

function Composer({ label, busy, disabled, send }: {
  label: string
  busy: boolean
  disabled: boolean
  send: (message: string) => Promise<boolean>
}) {
  const [draft, setDraft] = useState('')
  const input = useRef<HTMLInputElement>(null)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || disabled || !draft.trim()) return
    if (await send(draft.trim())) setDraft('')
  }
  const emojis = ['🏏', '🔥', '🙌', '👏']
  return <form className="fan-composer" onSubmit={event => void submit(event)}>
    <label className="sr-only" htmlFor="fan-chat-message">{label}</label>
    <input id="fan-chat-message" ref={input} maxLength={500} value={draft} placeholder={label}
      onChange={event => setDraft(event.target.value)}/>
    <div className="fan-composer-actions">
      <div className="fan-emoji-set" aria-label="Add an emoji">
        {emojis.map(emoji => <button key={emoji} type="button" aria-label={`Add ${emoji} emoji`}
          disabled={busy || disabled} onClick={() => {
            setDraft(value => `${value}${emoji}`)
            input.current?.focus()
          }}>{emoji}</button>)}
      </div>
      <button className="button compact primary" aria-label="Send message" disabled={busy || disabled || !draft.trim()}>
        <Send size={18}/><span className="sr-only">Send</span>
      </button>
    </div>
  </form>
}

function MessageLog({ children, active }: { children: ReactNode; active: boolean }) {
  const log = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (active && log.current) log.current.scrollTop = log.current.scrollHeight
  }, [active, children])
  return <div className="fan-log" role="log" aria-label="Fan chat messages" ref={log} tabIndex={0}>{children}</div>
}

function Chat({ active, connected, matchId }: { active: boolean; connected: boolean; matchId: string }) {
  const { events } = useLiveMatch()
  const [token, setToken] = useState(authToken)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [pendingText, setPendingText] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [reported, setReported] = useState<string[]>([])

  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    void clientFor().match(matchId).chatHistory(page, 30, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) {
        setMessages(data.items)
        setPages(data.pages ?? data.totalPages ?? Math.max(1, Math.ceil(data.total / data.limit)))
      }
    }).catch(() => {
      if (!controller.signal.aborted) setError('Chat history could not be loaded.')
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [active, matchId, page, refresh])

  const visibleMessages = [...messages]
  for (const event of events ?? []) {
    if (event.type === 'chat:message' && !visibleMessages.some(item => item.id === event.data.id)) {
      visibleMessages.push(event.data)
    } else if (event.type === 'chat:moderation') {
      const index = visibleMessages.findIndex(item => item.id === event.data.id)
      if (index >= 0) visibleMessages[index] = { ...visibleMessages[index], status: event.data.status }
    }
  }

  async function send(text: string) {
    if (!token) {
      setError('Sign in to join the live chat.')
      return false
    }
    if (!connected) {
      setError('You are offline. Reconnect before sending a message.')
      return false
    }
    setBusy(true)
    setError('')
    setNotice('')
    setPendingText(text)
    try {
      const { data } = await clientFor(token).match(matchId).chat(text)
      const entry = { ...data, status: data.status as ChatMessage['status'] }
      setMessages(items => items.some(item => item.id === entry.id) ? items : [...items, entry])
      setNotice(entry.status === 'held'
        ? 'Your message is waiting for a moderator and is not public yet.'
        : 'Message sent to the stands.')
      setPendingText('')
      return true
    } catch (reason) {
      if (reason instanceof MatchApiError && reason.status === 401) {
        localStorage.removeItem('krikbuzz_token')
        setToken(undefined)
        setError('Your session expired. Sign in again to chat.')
      } else if (reason instanceof MatchApiError && reason.status === 403) {
        setError(reason.message || 'This message could not be approved. Please keep chat respectful.')
      } else if (reason instanceof MatchApiError && reason.status === 429) {
        setError('Please wait a moment before sending another message.')
      } else {
        setError('Message could not be sent. Check your connection and retry.')
      }
      return false
    } finally {
      setBusy(false)
    }
  }

  async function report(id: string) {
    if (!token) {
      setError('Sign in to report a message.')
      return
    }
    try {
      await clientFor(token).match(matchId).reportChat(id, 'Inappropriate content')
      setReported(previous => [...previous, id])
      setNotice('Thanks. The message has been reported for review.')
      setError('')
    } catch (reason) {
      setError(reason instanceof MatchApiError && reason.status === 401
        ? 'Sign in again to report a message.' : 'Could not report this message. Try again.')
    }
  }

  const time = (value: string) => {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date)
  }
  return <section className="fan-panel chat-panel">
    <div>
      <p className="fan-kicker"><MessagesSquare/> Fan chat · this match</p>
      <p className="fan-chat-connection" data-connected={connected}>
        <span aria-hidden="true"/>{connected ? 'Connected to live chat' : 'Reconnecting · messages paused'}
      </p>
      {loading && <p role="status">Loading chat…</p>}
      {error && <p role="alert" className="fan-alert">{error}</p>}
      {error && !loading && <button className="fan-link" onClick={() => {
        setError('')
        setLoading(true)
        setRefresh(value => value + 1)
      }}>Retry chat history</button>}
      <MessageLog active={active}>
        {!loading && !visibleMessages.length && !error && <p className="fan-chat-empty">No messages yet. Be the first in the stands.</p>}
        {visibleMessages.filter(message => message.status !== 'rejected').map(message => {
          const author = message.authorName ?? message.author ?? 'Fan'
          const initials = author.split(/\s+/).filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase()
          const pending = message.status === 'held' || message.status === 'pending'
          return <article className="fan-message" key={message.id} data-pending={pending || undefined}>
            <span className="fan-avatar" aria-hidden="true">{initials}</span>
            <div className="fan-message-body">
              <div className="fan-message-meta"><b>{author}</b><time dateTime={message.createdAt}>{time(message.createdAt)}</time></div>
              <p>{message.message}</p>
              {pending && <small className="fan-pending-label">Awaiting moderator approval</small>}
            </div>
            {token && message.status !== 'held' && !reported.includes(message.id) &&
              <button className="fan-report" aria-label={`Report message from ${author}`}
                onClick={() => void report(message.id)}>Report</button>}
            {reported.includes(message.id) && <small className="fan-reported">Reported</small>}
          </article>
        })}
      </MessageLog>
      {pages > 1 && <Pagination page={page} pages={pages} onChange={value => {
        setLoading(true)
        setPage(value)
      }}/>}
      {!token ? <div className="fan-signin-prompt">
        <MessageCircle size={18}/><p>Sign in to share match reactions with other fans.</p>
        <Link className="fan-inline-link" to="/login">Sign in</Link>
      </div> : <>
        <Composer label="Message the stands" busy={busy} disabled={!connected} send={send}/>
        <p className="fan-composer-note" role="status">{notice || (busy ? `Sending “${pendingText}”…` : 'Keep it friendly · 500 characters max')}</p>
        {error && pendingText && !busy && <button className="fan-link" onClick={() => void send(pendingText)}>Retry message <ArrowUpRight size={16}/></button>}
      </>}
    </div>
    <aside>
      <h3>In the stands</h3>
      <p>Share your read on the game, celebrate the big moments and keep it welcoming for every fan.</p>
      <p>Messages may be held for review before they appear publicly.</p>
      {!connected && <p role="status" className="fan-offline">When the live connection returns, you can jump back in.</p>}
    </aside>
  </section>
}

function Intelligence({ match, active }: { match: LiveMatch; active: boolean }) {
  const [insight, setInsight] = useState<MatchInsight>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    clientFor().match(match.id).insights(controller.signal)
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

function Ask({ match, active }: { match: LiveMatch; active: boolean }) {
  const [replies, update] = useState<Array<Reply & { revision?: number }>>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [lastQuestion, setLastQuestion] = useState('')
  async function ask(question: string) {
    if (busy) return false
    setBusy(true)
    setError('')
    setLastQuestion(question)
    const token = authToken()
    if (!token) {
      setError('Sign in to ask the match. The match score remains available without AI.')
      setBusy(false)
      return false
    }
    try {
      const response = await clientFor(token).match(match.id).ask(question)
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
      <form className="fan-composer" onSubmit={event => {
        event.preventDefault()
        const form = event.currentTarget
        const input = form.elements.namedItem('question') as HTMLInputElement
        if (input.value.trim()) void ask(input.value.trim()).then(sent => { if (sent) input.value = '' })
      }}>
        <input name="question" maxLength={500} placeholder="Ask a question" aria-label="Ask a question"/>
        <button className="button compact primary" disabled={busy}><Send size={18}/></button>
      </form>
      {error && <p className="fan-alert" role="alert">{error}</p>}
      {!!error && lastQuestion && <button className="fan-link" disabled={busy}
        onClick={() => void ask(lastQuestion)}>Retry last question <ArrowUpRight size={16}/></button>}
      <button className="fan-link" disabled={!replies.length} onClick={() => { update([]); setError('') }}>Clear conversation</button>
    </div>
    <div>
      <h3>Suggested questions</h3>
      {questions.map(question => <button key={question} className="fan-link"
        onClick={() => void ask(question)}>{question}<ArrowUpRight size={17}/></button>)}
      <p>Answers reference the latest committed scorecard.</p>
    </div>
  </div>
}

export default function Fans({ section, match, connected }: FanProps) {
  return <>
    <div hidden={section !== 'Predictions'}>
      <PredictionPanel match={match} active={section === 'Predictions'} connected={connected}/>
    </div>
    <div hidden={section !== 'Leaderboard'}>
      <Standings matchId={match.id} active={section === 'Leaderboard'}/>
    </div>
    <div hidden={section !== 'Fan chat'}>
      <Chat key={match.id} active={section === 'Fan chat'} connected={connected} matchId={match.id}/>
    </div>
    <div hidden={section !== 'Ask the Match'}><Ask match={match} active={section === 'Ask the Match'}/></div>
    <div hidden={section !== 'Match Intelligence'}>
      <Intelligence match={match} active={section === 'Match Intelligence'}/>
    </div>
  </>
}
