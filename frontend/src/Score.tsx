import { IndiaFlag, AustraliaFlag } from './Flags'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useLiveMatch } from './live/useLiveMatch'
import type { BallDelivery, TeamCode } from './live/types'

function overs(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`
}

function scoreFor(match: ReturnType<typeof useLiveMatch>['match'], team: TeamCode) {
  return match.innings.find(innings => innings.battingTeam === team)
}

function deliveryLabel(delivery: BallDelivery): string {
  if (delivery.kind === 'wicket') return 'W'
  if (delivery.kind === 'wide') return 'WD'
  if (delivery.kind === 'no-ball') return 'NB'
  return String(delivery.totalRuns)
}

const connectionLabel = {
  connecting: 'Connecting…',
  connected: 'Live feed',
  reconnecting: 'Reconnecting…',
  offline: 'Offline demo',
} as const

export default function Score({ detail = false }: { detail?: boolean }) {
  const { match, connection, error } = useLiveMatch()
  const currentInnings = match.innings.at(-1)!
  const recent = match.deliveries
    .filter(delivery => delivery.innings === match.inningsNumber)
    .slice(-6)
  const activeBatters = currentInnings.batting.filter(batter =>
    batter.playerId === currentInnings.strikerId || batter.playerId === currentInnings.nonStrikerId)
  const activeBowlers = currentInnings.bowling
    .filter(bowler => bowler.legalBalls > 0 || bowler.playerId === currentInnings.currentBowlerId)
    .slice(-2)
  const india = scoreFor(match, 'IND')
  const australia = scoreFor(match, 'AUS')

  return <section className="score" data-detail={detail} aria-label="India vs Australia live score">
    <div className="status">
      <strong className="flex items-center gap-2" data-connection={connection}>
        <span className="live-dot"/>{match.status === 'complete' ? 'Full time' : 'Live'} <b>·</b> T20
      </strong>
      <small aria-live="polite" title={error ?? undefined}>{connectionLabel[connection]}</small>
    </div>
    <div className="teams">
      <div><span className="team"><IndiaFlag/> <abbr title="India">IND</abbr></span>
        <strong>{india ? `${india.runs}/${india.wickets}` : '—'}</strong>
        <small>({india ? overs(india.legalBalls) : 'Yet to bat'}{india ? ' ov' : ''})</small>
      </div>
      <span className="versus">vs</span>
      <div><span className="team"><AustraliaFlag/> <abbr title="Australia">AUS</abbr></span>
        <strong>{australia ? `${australia.runs}/${australia.wickets}` : '—'}</strong>
        <small>({australia ? overs(australia.legalBalls) : 'Yet to bat'}{australia ? ' ov' : ''})</small>
      </div>
    </div>
    <div><span className="metric" title="Current run rate">CRR</span><strong>{match.currentRunRate}</strong></div>
    <div><span className="metric">Last 6 balls</span>
      <ol className="balls flex">{recent.map(ball => {
        const label = deliveryLabel(ball)
        return <li key={ball.id} data-ball={label}>{label}</li>
      })}</ol>
    </div>
    <p className="equation">{match.summary}</p>
    {!detail && <Link className="button outline-action" to="/match/demo">View Match <ArrowRight size={17}/></Link>}
    {detail && <div className="match-live-details">
      <div>
        <p className="metric">Batting · {match.teams.find(team => team.code === currentInnings.battingTeam)?.name}</p>
        {activeBatters.length > 0 ? <ul className="live-stat-list">
          {activeBatters.map(batter => <li key={batter.playerId}>
            <strong>{batter.playerName}</strong>
            <span>{batter.runs} <small>({batter.ballsFaced})</small></span>
            <small>SR {batter.strikeRate.toFixed(1)}</small>
          </li>)}
        </ul> : <p className="live-empty">Waiting for the first delivery.</p>}
        <p className="live-rates">
          <span>CRR <b>{match.currentRunRate}</b></span>
          <span>RRR <b>{match.requiredRunRate ?? '—'}</b></span>
        </p>
        <p className="metric live-bowling-title">Bowling · {match.teams.find(team => team.code === currentInnings.bowlingTeam)?.name}</p>
        {activeBowlers.length > 0 ? <ul className="live-stat-list">
          {activeBowlers.map(bowler => <li key={bowler.playerId}>
            <strong>{bowler.playerName}</strong>
            <span>{overs(bowler.legalBalls)} · {bowler.runsConceded}/{bowler.wickets}</span>
            <small>ECON {bowler.economy.toFixed(1)}</small>
          </li>)}
        </ul> : <p className="live-empty">Bowling figures will appear with the first over.</p>}
      </div>
      <div>
        <p className="metric">Ball-by-ball commentary</p>
        {match.commentary.length > 0 ? <ol className="match-commentary" aria-live="polite" aria-relevant="additions">
          {match.commentary.slice(-4).reverse().map(entry =>
            <li key={entry.id}>
              <span>{entry.text.split(':', 1)[0]}</span>
              <p>{entry.text.slice(entry.text.indexOf(':') + 1).trim()}</p>
            </li>)}
        </ol> : <p className="live-empty">Waiting for live commentary…</p>}
      </div>
    </div>}
  </section>
}
