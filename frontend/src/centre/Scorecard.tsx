import { overs, summarizeOvers } from '../live/match'
import type { InningsState, LiveMatch } from '../live/types'

function Innings({ match, stats }: { match: LiveMatch; stats: InningsState }) {
  const team = match.teams.find(team => team.code === stats.battingTeam)!.name
  const opposition = match.teams.find(team => team.code === stats.bowlingTeam)!.name
  const spells = summarizeOvers(match.deliveries.filter(ball => ball.innings === stats.number))
  const active = !stats.completed
  return <details className="mc-panel mc-card" open={stats.number === match.inningsNumber}>
    <summary>{team} · {stats.runs}/{stats.wickets} ({overs(stats.legalBalls)} ov)</summary>
    <div role="region" tabIndex={0} aria-label={team + ' batting and opposition bowling'}>
      <table>
        <caption>{team} batting</caption>
        <thead><tr><th>Batter</th><th>Runs</th><th>Balls</th><th>4s</th><th>6s</th><th>SR</th></tr></thead>
        <tbody>{stats.batting.map(row => {
          const striker = stats.strikerId === row.playerId
          const batted = striker || stats.nonStrikerId === row.playerId || row.ballsFaced > 0 || row.isOut
          return <tr key={row.playerId}>
            <th scope="row">{row.playerName}{striker && active && <em aria-label="On strike"> *</em>}
              <small>{row.dismissal ?? (batted ? 'Not out' : active ? 'Yet to bat' : 'Did not bat')}</small></th>
            {batted ? <>
              <td>{row.runs}</td><td>{row.ballsFaced}</td><td>{row.fours}</td><td>{row.sixes}</td>
              <td>{row.ballsFaced ? row.strikeRate.toFixed(2) : '—'}</td>
            </> : <td colSpan={5}>—</td>}
          </tr>
        })}</tbody>
        <tfoot>
          <tr><th>Extras</th><td>{stats.extras.total}</td><td colSpan={4}>{stats.extras.wides} WD · {stats.extras.noBalls} NB</td></tr>
          <tr><th>Total</th><td>{stats.runs}/{stats.wickets}</td><td colSpan={4}>{overs(stats.legalBalls)} ov</td></tr>
        </tfoot>
      </table>
      <table>
        <caption>{opposition} bowling</caption>
        <thead><tr><th>Bowler</th><th>Ov</th><th>M</th><th>Runs</th><th>W</th><th>Econ</th></tr></thead>
        <tbody>{stats.bowling.filter(row => row.legalBalls || row.wides || row.noBalls ||
          (active && stats.currentBowlerId === row.playerId)).map(row => <tr key={row.playerId}>
          <th scope="row">{row.playerName}</th><td>{overs(row.legalBalls)}</td>
          <td>{spells.filter(over => over.bowlerId === row.playerId && over.legal === 6 && !over.runs).length}</td>
          <td>{row.runsConceded}</td><td>{row.wickets}</td><td>{row.legalBalls ? row.economy.toFixed(2) : '—'}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p>Fall of wickets</p>
    {stats.fallOfWickets.map(f => `${f.runs}/${f.wicket} (${f.batterName}, ${overs(f.legalBalls)} ov)`).join(' · ') || 'None'}
  </details>
}

export default function Scorecard({ match }: { match: LiveMatch }) {
  return match.innings.map(stats => <Innings key={stats.number} stats={stats} match={match}/>)
}
