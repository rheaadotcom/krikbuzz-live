import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { summarizeOvers } from '../live/match'
import type { LiveMatch, TeamCode } from '../live/types'

type Point = {label: string, IND?: number, AUS?: number}
const teams = {IND: 'var(--accent)', AUS: '#ffc952'}

function Chart({ title, data, bar = false }: { title: string, data: Point[], bar?: boolean }) {
  const Plot = bar ? BarChart : LineChart
  return <section className="mc-panel mc-plot">
    <h2>{title}</h2>
    <div style={{height:220}}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <Plot data={data} title={title}>
          <CartesianGrid vertical={false} stroke="var(--border)"/>
          <XAxis dataKey="label" tick={{fill:'var(--muted)'}}/>
          <YAxis width={36} tick={{fill:'var(--muted)'}}/>
          <Tooltip contentStyle={{background:'var(--ink)',borderColor:'var(--border)'}} cursor={{fill:'var(--raised)'}}/>
          {Object.entries(teams).map(([team, colour]) => bar ?
            <Bar key={team} dataKey={team} fill={colour} isAnimationActive={false}/> :
            <Line key={team} dataKey={team} stroke={colour} dot={{ r: 2 }} strokeWidth={2} isAnimationActive={false}/>)}
        </Plot>
      </ResponsiveContainer>
    </div>
    <details><summary>View data</summary>
      <table><caption className="sr-only">{title}</caption>
        <thead><tr><th>Interval</th><th>IND</th><th>AUS</th></tr></thead>
        <tbody>{data.map(row => <tr key={row.label}><th scope="row">{row.label}</th>
          <td>{row.IND ?? '—'}</td><td>{row.AUS ?? '—'}</td></tr>)}</tbody>
      </table>
    </details>
  </section>
}

export default function Analytics({ match }: { match: LiveMatch }) {
  if (!match.deliveries.length) return <p role="status">Charts will appear after the first delivery.</p>
  const balls = (team: TeamCode) => {
    const frame = match.innings.find(inn => inn.battingTeam === team)
    return match.deliveries.filter(ball => ball.innings === frame?.number)
  }
  const india = balls('IND')
  const australia = balls('AUS')
  const aus = summarizeOvers(australia)
  const ind = summarizeOvers(india)
  function byOver(metric: 'runs' | 'total' | 'rate') {
    return Array.from({length: Math.max(ind.length, aus.length)}, (_, i) =>
      ({label: String(i + 1), IND: ind[i]?.[metric], AUS: aus[i]?.[metric]}))
  }
  const boundaries = [4, 6].map(runs => ({
    label: runs === 4 ? 'Fours' : 'Sixes',
    IND: india.length ? india.filter(ball => ball.batterRuns === runs).length : undefined,
    AUS: australia.length ? australia.filter(ball => ball.batterRuns === runs).length : undefined,
  }))
  const phases = [[1, 6], [7, 15], [16, 20]].map(([start, end]) => {
    const sum = (overs: typeof ind) => overs.length < start ? undefined
      : overs.slice(start - 1, end).reduce((total, row) => total + row.runs, 0)
    return {label: start + '–' + end, IND: sum(ind), AUS: sum(aus)}
  })
  return <>
    <p className="mc-key"><b style={{color: teams.IND}}>● IND</b> <b style={{color: teams.AUS}}>● AUS</b> By over, including partial overs</p>
    <div className="mc-plots">
      <Chart title="Runs per over" data={byOver('runs')} bar/>
      <Chart title="Cumulative runs" data={byOver('total')}/>
      <Chart title="Run rate" data={byOver('rate')}/>
      <Chart title="Boundary distribution" data={boundaries} bar/>
      <Chart title="Match progression · Runs by phase" data={phases} bar/>
    </div>
  </>
}
