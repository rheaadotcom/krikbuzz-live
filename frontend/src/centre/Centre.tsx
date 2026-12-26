import { lazy, Suspense, useEffect, useState } from 'react'
import { ChevronRight, RotateCcw, Unplug } from 'lucide-react'
import { AustraliaFlag, IndiaFlag } from '../Flags'
import { chase, first, score, target, type Delivery } from './fixture'
import Pitch from './Pitch'
import Fans from './Fans'
import Scorecard from './Scorecard'
import './centre.css'

const Analytics = lazy(() => import('./Analytics'))
const tabs = ['Overview', 'Scorecard', 'Analytics', 'Predictions', 'Leaderboard', 'Fan chat', 'Ask the Match'] as const
type Section = typeof tabs[number]
const australia = score(first)

function result(ball: Delivery) {
  return ball.wicket ? 'W' : ball.runs
}

function Scoreboard({ deliveries }: { deliveries: Delivery[] }) {
  const india = score(deliveries)
  const needed = target - india.runs
  const left = chase.length - deliveries.length
  const bowler = india.bowling.find(row => row.name === india.bowler)
  const batters = left ? [india.striker, india.nonStriker] :
    india.batting.filter(player => player.dismissal === 'Not out').map(player => player.name)
  return <>
    <section className="mc-score" aria-label="Live demo score">
      <div className="mc-teams">
        <div><span className="team"><IndiaFlag/>IND</span><strong>{india.runs}/{india.wickets}</strong><small>{india.overs} ov</small></div>
        <span>VS</span>
        <div><span className="team"><AustraliaFlag/>AUS</span><strong>{australia.runs}/{australia.wickets}</strong><small>{australia.overs} ov</small></div>
      </div>
      <div className="mc-chase">
        <p role="status">{needed <= 0 ? 'India win' : left ? <>India need <b>{needed}</b> from <b>{left}</b> {left === 1 ? 'ball' : 'balls'}</> :
          needed === 1 ? 'Match tied' : 'Australia win'}</p>
        <div>Target <b>{target}</b> <abbr title="Current run rate">CRR</abbr> <b>{india.rate.toFixed(2)}</b>
          <abbr title="Required run rate">RRR</abbr> <b>{left && needed > 0 ? (needed * 6 / left).toFixed(2) : '—'}</b></div>
      </div>
      <div className="mc-recent"><span className="metric">Last 6 balls</span>
        <ol className="balls flex">{deliveries.slice(-6).map(ball =>
          <li key={ball.sequence} data-ball={result(ball)}>{result(ball)}</li>)}</ol>
      </div>
    </section>
    <details open className="mc-players">
      <summary>{left ? 'At the crease' : 'Final pair'}</summary>
      <div>
        {batters.map((name, index) => {
          const player = india.batting.find(row => row.name === name)
          return <p key={index}>{name || '—'}{!index && left > 0 && <em aria-label="On strike"> *</em>}
            <b>{player?.runs ?? 0}</b> ({player?.balls ?? 0})</p>
        })}
        <p><span>{left ? 'Bowling' : 'Final bowler'}</span>{india.bowler}<b>{bowler?.wickets ?? 0}–{bowler?.runs ?? 0}</b> ({bowler?.overs ?? '0.0'})</p>
      </div>
    </details>
  </>
}

function Commentary({ deliveries, loading = false }: { deliveries: Delivery[], loading?: boolean }) {
  const [innings, setInnings] = useState(2)
  const rows = innings === 2 ? deliveries : first
  return <section className="mc-feed mc-panel">
    <div className="mc-feed-head">
      <h2>Commentary</h2>
      <select aria-label="Commentary innings" value={innings} onChange={e => setInnings(Number(e.target.value))}>
        <option value="2">2nd · IND</option>
        <option value="1">1st · AUS</option>
      </select>
    </div>
    {loading || !rows.length ? <p role="status">{loading ? 'Loading deliveries…' : 'Waiting for the first ball.'}</p> :
      <ol key={innings} tabIndex={0} aria-label="Deliveries, newest first, times in IST" aria-live="polite" aria-relevant="additions text">
        {rows.slice().reverse().map(ball =>
          <li key={ball.sequence} data-result={result(ball)}>
            <div>{ball.over - 1}.{ball.ball}<strong>{result(ball)}</strong></div>
            <div><small>#{ball.sequence} · {ball.time} IST</small>
              <b>{ball.bowler.split(' ').at(-1)} to {ball.batter.split(' ').at(-1)}</b>
              <p>{ball.text || 'Commentary pending…'}</p></div>
          </li>)}
      </ol>}
  </section>
}

export default function Centre() {
  const [count, setCount] = useState(98)
  const [replay, setReplay] = useState(0)
  const [section, setSection] = useState<Section>('Overview')
  const deliveries = chase.slice(0, count)
  const complete = count === chase.length
  const fanSection = section === 'Overview' || section === 'Scorecard' || section === 'Analytics' ? null : section
  useEffect(() => { document.title = 'India vs Australia · Match Centre | Krikbuzz Live' }, [])

  function advance() {
    if (complete) {
      setReplay(replay + 1)
      setCount(98)
    } else setCount(count + 1)
  }

  return <div className="frame mc">
    <div className="mc-title">
      <h1>India <em>vs</em> Australia</h1>
      <span>{complete ? 'Final' : '2nd innings'} · T20</span>
      <span role="status"><Unplug size={14}/> Offline demo</span>
      <button onClick={advance} title={complete ? 'Reset the demo and clear local interactions' : 'Simulate the next delivery'}>
        {complete ? <>Reset demo <RotateCcw size={16}/></> : <>Next ball <ChevronRight size={17}/></>}
      </button>
    </div>
    <Scoreboard deliveries={deliveries}/>
    <nav className="mc-tabs" aria-label="Match sections">{tabs.map(tab =>
      <button key={tab} aria-pressed={section === tab} onClick={e => {
        setSection(tab)
        e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }}>{tab}</button>)}</nav>
    {section === 'Overview' && <div className="mc-overview">
      <Pitch delivery={deliveries[count - 1]}/>
      <Commentary deliveries={deliveries}/>
    </div>}
    {section === 'Scorecard' && <Scorecard deliveries={deliveries}/>}
    {section === 'Analytics' && <Suspense fallback={<p role="status">Loading charts…</p>}>
      <Analytics deliveries={deliveries}/>
    </Suspense>}
    <div hidden={!fanSection}>
      <Fans key={replay} section={fanSection ?? 'Predictions'} over={Math.floor(count / 6) + 2} deliveries={deliveries}/>
    </div>
  </div>
}
