import { first, score, type Delivery } from './fixture'

function Innings({ team, deliveries }: { team: string, deliveries: Delivery[] }) {
  const stats = score(deliveries)
  return <details className="mc-panel mc-card" open={team === 'India'}>
    <summary>{team} · {stats.runs}/{stats.wickets} ({stats.overs} ov)</summary>
    <div role="region" tabIndex={0} aria-label={team + ' batting and opposition bowling'}>
      <table>
        <caption>{team} batting</caption>
        <thead><tr><th>Batter</th><th>Runs</th><th>Balls</th><th>4s</th><th>6s</th><th>SR</th></tr></thead>
        <tbody>{stats.batting.map(row => <tr key={row.name}>
          <th scope="row">{row.name}<small>{row.dismissal || 'Not out'}</small></th>
          <td>{row.runs}</td><td>{row.balls}</td><td>{row.fours}</td><td>{row.sixes}</td>
          <td>{row.balls ? (row.runs * 100 / row.balls).toFixed(2) : '—'}</td>
        </tr>)}</tbody>
        <tfoot>
          <tr><th>Extras</th><td>{stats.extras}</td><td colSpan={4}/></tr>
          <tr><th>Total</th><td>{stats.runs}/{stats.wickets}</td><td colSpan={4}>{stats.overs} ov</td></tr>
        </tfoot>
      </table>
      <table>
        <caption>{team === 'India' ? 'Australia' : 'India'} bowling</caption>
        <thead><tr><th>Bowler</th><th>Ov</th><th>M</th><th>Runs</th><th>W</th><th>Econ</th></tr></thead>
        <tbody>{stats.bowling.map(row => <tr key={row.name}>
          <th scope="row">{row.name}</th><td>{row.overs}</td><td>{row.maidens}</td>
          <td>{row.runs}</td><td>{row.wickets}</td><td>{row.economy.toFixed(2)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p>Fall of wickets</p>
    {stats.fall.join(' · ') || 'None'}
  </details>
}

export default function Scorecard({ deliveries }: { deliveries: Delivery[] }) {
  return <>
    <Innings team="India" deliveries={deliveries}/>
    <Innings team="Australia" deliveries={first}/>
  </>
}
