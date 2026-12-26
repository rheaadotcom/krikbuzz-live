import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { first, type Delivery } from './fixture'

function summarize(deliveries: Delivery[]) {
  let total = 0
  return Array.from({length: Math.ceil(deliveries.length / 6)}, (_, i) => {
    const balls = deliveries.slice(i * 6, i * 6 + 6)
    const runs = balls.reduce((sum, ball) => sum + ball.runs, 0)
    total += runs
    return { runs, total, rate: Number((total * 6 / (i * 6 + balls.length)).toFixed(2)) }
  })
}

type Point = {label: string, IND?: number, AUS: number}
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
            <Line key={team} dataKey={team} stroke={colour} dot={false} strokeWidth={2} isAnimationActive={false}/>)}
        </Plot>
      </ResponsiveContainer>
    </div>
    <details><summary>View data</summary>
      <table><caption className="sr-only">{title}</caption>
        <thead><tr><th>Interval</th><th>IND</th><th>AUS</th></tr></thead>
        <tbody>{data.map(row => <tr key={row.label}><th scope="row">{row.label}</th>
          <td>{row.IND ?? '—'}</td><td>{row.AUS}</td></tr>)}</tbody>
      </table>
    </details>
  </section>
}

export default function Analytics({ deliveries }: { deliveries: Delivery[] }) {
  const aus = summarize(first)
  const ind = summarize(deliveries)
  function byOver(metric: 'runs' | 'total' | 'rate') {
    return aus.map((row, i) => ({label: String(i + 1), IND: ind[i]?.[metric], AUS: row[metric]}))
  }
  const boundaries = [4, 6].map(runs => ({
    label: runs === 4 ? 'Fours' : 'Sixes',
    IND: deliveries.filter(ball => ball.runs === runs).length,
    AUS: first.filter(ball => ball.runs === runs).length,
  }))
  const phases = [[1, 6], [7, 15], [16, 20]].map(([start, end]) => {
    const sum = (overs: typeof ind) => overs.slice(start - 1, end).reduce((total, row) => total + row.runs, 0)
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
