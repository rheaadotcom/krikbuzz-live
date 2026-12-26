import { IndiaFlag, AustraliaFlag } from './Flags'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useLiveMatch } from './live/useLiveMatch'
import { connectionLabel, currentBalls, deliveryLabel, overs } from './live/match'

export default function Score({ detail = false }: { detail?: boolean }) {
  const { match, connection, error } = useLiveMatch()
  if (!match) return <section className="score score-wait" aria-label="India vs Australia T20 simulation">
    <div className="status">
      <strong data-connection={connection}><span className="live-dot"/>Simulated T20</strong>
      <small role="status">{connectionLabel[connection]}</small>
    </div>
    <p className="equation">India vs Australia · Waiting for scores</p>
    <Link className="button outline-action" to="/match/demo">View Match <ArrowRight size={17}/></Link>
  </section>
  const currentInnings = match.innings.at(-1)!
  const recent = currentBalls(match).slice(-6)
  const activeBatters = currentInnings.batting.filter(batter =>
    batter.playerId === currentInnings.strikerId || batter.playerId === currentInnings.nonStrikerId)
  const activeBowlers = currentInnings.bowling.filter(bowler => bowler.playerId === currentInnings.currentBowlerId)
  const india = match.innings.find(inn => inn.battingTeam === 'IND')
  const australia = match.innings.find(inn => inn.battingTeam === 'AUS')

  return <section className="score" data-detail={detail} aria-label="India vs Australia simulated score">
    <div className="status">
      <strong className="flex items-center gap-2" data-connection={connection}>
        <span className="live-dot"/>Simulated T20
      </strong>
      <small aria-live="polite" title={error ?? undefined}>{connectionLabel[connection]}</small>
    </div>
    <div className="teams">
      <div data-active={currentInnings.battingTeam === 'IND'}><span className="team"><IndiaFlag/> <abbr title="India">IND</abbr></span>
        <strong>{india ? `${india.runs}/${india.wickets}` : '—'}</strong>
        <small>({india ? overs(india.legalBalls) : 'Yet to bat'}{india ? ' ov' : ''})</small>
      </div>
      <span className="versus">vs</span>
      <div data-active={currentInnings.battingTeam === 'AUS'}><span className="team"><AustraliaFlag/> <abbr title="Australia">AUS</abbr></span>
        <strong>{australia ? `${australia.runs}/${australia.wickets}` : '—'}</strong>
        <small>({australia ? overs(australia.legalBalls) : 'Yet to bat'}{australia ? ' ov' : ''})</small>
      </div>
    </div>
    <div><span className="metric" title="Current run rate">CRR</span><strong>{match.currentRunRate}</strong></div>
    <div><span className="metric">Last 6 balls</span>
      {!recent.length && <small>Awaiting first ball</small>}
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
