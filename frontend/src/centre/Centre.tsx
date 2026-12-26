import { Fragment, lazy, Suspense, useEffect, useState } from 'react'
import { Radio, RefreshCw, Unplug } from 'lucide-react'
import { AustraliaFlag, IndiaFlag } from '../Flags'
import { connectionLabel, currentBalls, deliveryLabel, overs } from '../live/match'
import { useLiveMatch } from '../live/useLiveMatch'
import type { LiveMatch } from '../live/types'
import Pitch from './Pitch'
import Fans from './Fans'
import Scorecard from './Scorecard'
import './centre.css'

const Analytics = lazy(() => import('./Analytics'))
const tabs = ['Overview', 'Scorecard', 'Analytics', 'Predictions', 'Leaderboard', 'Fan chat', 'Ask the Match', 'Match Intelligence'] as const
type Section = typeof tabs[number]
const timeIST = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', timeStyle: 'medium' })

function Scoreboard({ match }: { match: LiveMatch }) {
  const active = match.innings.at(-1)!
  const team = match.teams.find(team => team.code === active.battingTeam)!
  const bowler = active.bowling.find(row => row.playerId === active.currentBowlerId)
  const recent = currentBalls(match).slice(-6)
  const complete = match.status === 'complete'
  return <>
    <section className="mc-score" aria-label="Simulated T20 score">
      <div className="mc-teams">
        {match.teams.map(({ code }, index) => {
          const frame = match.innings.find(inn => inn.battingTeam === code)
          return <Fragment key={code}>
            {index === 1 && <span>VS</span>}
            <div data-active={active.battingTeam === code}>
              <span className="team">{code === 'IND' ? <IndiaFlag/> : <AustraliaFlag/>}{code}</span>
              <strong>{frame ? `${frame.runs}/${frame.wickets}` : '—'}</strong>
              <small>{frame ? overs(frame.legalBalls) + ' ov' : 'Yet to bat'}</small>
            </div>
          </Fragment>
        })}
      </div>
      <div className="mc-chase">
        <p role="status">{complete ? match.result : match.remainingRuns === null
          ? <>{team.name} batting · <b>{match.remainingBalls}</b> balls left</>
          : <>{team.name} need <b>{match.remainingRuns}</b> from <b>{match.remainingBalls}</b> {match.remainingBalls === 1 ? 'ball' : 'balls'}</>}</p>
        <div>{active.freeHit && !complete && <em>Free hit · </em>}{match.target !== null && <>Target <b>{match.target}</b></>}
          <abbr title="Current run rate">CRR</abbr> <b>{match.currentRunRate}</b>
          <abbr title="Required run rate">RRR</abbr> <b>{match.requiredRunRate ?? '—'}</b></div>
      </div>
      <div className="mc-recent"><span className="metric">Last 6 balls</span>
        {recent.length ? <ol className="balls flex">{recent.map(ball =>
          <li key={ball.id} data-ball={deliveryLabel(ball)}>{deliveryLabel(ball)}</li>)}</ol> : 'Awaiting first ball'}
      </div>
    </section>
    <details open className="mc-players">
      <summary>{complete ? 'Final figures' : 'At the crease'}</summary>
      <div>
        {[active.strikerId, active.nonStrikerId].map(id => {
          const player = active.batting.find(row => row.playerId === id)
          return player && <p key={player.playerId}>{player.playerName}
            {id === active.strikerId && !complete && <em aria-label="On strike"> *</em>}
            <b>{player.runs}</b> ({player.ballsFaced})</p>
        })}
        {bowler && <p><span>{complete ? 'Final bowler' : 'Bowling'}</span>{bowler.playerName}
          <b>{bowler.wickets}–{bowler.runsConceded}</b> ({overs(bowler.legalBalls)})</p>}
      </div>
    </details>
  </>
}

function Commentary({ match }: { match: LiveMatch }) {
  const [selected, select] = useState<number>()
  const innings = selected ?? match.inningsNumber
  const rows = match.deliveries.filter(ball => ball.innings === innings).reverse()
  return <section className="mc-feed mc-panel">
    <div className="mc-feed-head">
      <h2>Commentary</h2>
      <select aria-label="Commentary innings" value={innings} onChange={e => select(Number(e.target.value))}>
        {match.innings.map(frame => <option key={frame.number} value={frame.number}>
          {frame.number === 1 ? '1st' : '2nd'} · {frame.battingTeam}
        </option>)}
      </select>
    </div>
    {!rows.length ? <p role="status">Waiting for the first ball.</p> :
      <ol key={innings} tabIndex={0} aria-label="Deliveries, newest first, times in IST" aria-live="polite" aria-relevant="additions text">
        {rows.map(ball =>
          <li key={ball.id} data-result={deliveryLabel(ball)}>
            <div>{ball.overNumber - 1}.{ball.ballNumber}<strong>{deliveryLabel(ball)}</strong></div>
            <div><small>#{ball.sequence} · {timeIST.format(new Date(ball.occurredAt))} IST · {ball.scoreAfter.runs}/{ball.scoreAfter.wickets}</small>
              <b>{ball.bowlerName} to {ball.batterName}</b>
              <p>{ball.commentary}{ball.aiEnhanced && <em> · AI enhanced</em>}</p></div>
          </li>)}
      </ol>}
  </section>
}

export default function Centre({ initialSection = 'Overview' }: { initialSection?: Section }) {
  const { match, connection } = useLiveMatch()
  const [section, setSection] = useState<Section>(initialSection)
  const fanSection = section === 'Overview' || section === 'Scorecard' || section === 'Analytics' ? null : section
  const Status = connection === 'connected' ? Radio : connection === 'offline' ? Unplug : RefreshCw
  const status = !match ? '' : match.status === 'complete' ? 'Final' : match.inningsNumber === 1 ? '1st innings' : '2nd innings'
  useEffect(() => { document.title = 'India vs Australia · T20 simulation | Krikbuzz Live' }, [])

  return <div className="frame mc">
    <div className="mc-title">
      <h1>India <em>vs</em> Australia</h1>
      <span>Simulated T20{status && ' · ' + status}</span>
      <span role="status" data-connection={connection}><Status size={16}/>{connectionLabel[connection]}
        {match && connection !== 'connected' && ' · Last score'}</span>
    </div>
    {!match ? <section className="mc-panel mc-wait" role="status">
      <Radio size={28}/><h2>{connection === 'offline' ? 'Simulator offline' : 'Connecting to the simulator…'}</h2>
      <p>Scores and commentary will appear when the match feed connects.</p>
    </section> : <>
      <Scoreboard match={match}/>
      <nav className="mc-tabs" aria-label="Match sections">{tabs.map(tab =>
        <button key={tab} aria-pressed={section === tab} onClick={e => {
          setSection(tab)
          e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }}>{tab}</button>)}</nav>
      {section === 'Overview' && <div className="mc-overview">
        <Pitch delivery={match.deliveries.at(-1)}/>
        <Commentary key={match.runId} match={match}/>
      </div>}
      {section === 'Scorecard' && <Scorecard match={match}/>}
      {section === 'Analytics' && <Suspense fallback={<p role="status">Loading charts…</p>}>
        <Analytics match={match}/>
      </Suspense>}
      <div hidden={!fanSection}>
        <Fans key={match.runId} section={fanSection ?? 'Predictions'} match={match} connected={connection === 'connected'}/>
      </div>
    </>}
  </div>
}
