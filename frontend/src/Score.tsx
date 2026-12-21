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

function IndiaFlag() {
  return <svg viewBox="0 0 36 24" aria-hidden="true">
    <path fill="var(--flag-saffron)" d="M0 0h36v8H0z"/><path fill="var(--flag-white)" d="M0 8h36v8H0z"/>
    <path fill="var(--flag-green)" d="M0 16h36v8H0z"/>
    <circle cx="18" cy="12" r="3.5" stroke="var(--flag-navy)" strokeWidth=".5" fill="none"/>
    {Array.from({length:24}, (_, i) =>
      <path key={i} stroke="var(--flag-navy)" strokeWidth=".25" d="M18 12v-3.5" transform={`rotate(${i*15} 18 12)`}/>)}
  </svg>
}

function AustraliaFlag() {
  return <svg viewBox="0 0 36 24" aria-hidden="true">
    <path fill="var(--flag-blue)" d="M0 0h36v24H0z"/>
    <path stroke="var(--flag-white)" strokeWidth="2.4" d="M0 0l18 11M0 11L18 0"/>
    <path stroke="var(--flag-red)" strokeWidth="1" d="M0 0l18 11M0 11L18 0"/>
    <path stroke="var(--flag-white)" strokeWidth="4" d="M0 5.5h18M9 0v11"/>
    <path stroke="var(--flag-red)" strokeWidth="2.5" d="M0 5.5h18M9 0v11"/>
    {[[9,17.5,1.4],[26,4],[22,10],[32,8],[29,13,.5],[26,19]].map(([x,y,s=0.85]) =>
      <path key={y} fill="var(--flag-white)" transform={`translate(${x} ${y}) scale(${s})`}
        d="M0-2.5 .55-1.1 2-1.6 1.25-.3 2.45.55 1 1 1.1 2.3 0 1.4-1.1 2.3-1 1-2.45.55-1.25-.3-2-1.6-.55-1.1Z"/>)}
  </svg>
}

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
