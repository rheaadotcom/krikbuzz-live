import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { demo } from './demo'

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
  return <section className="score" aria-label="India vs Australia simulated demo score">
    <div className="status">
      <strong className="flex items-center gap-2"><span className="live-dot"/>Live <b>·</b> T20</strong>
      <small>Simulated demo</small>
    </div>
    <div className="teams">
      <div><span className="team"><IndiaFlag/> <abbr title="India">IND</abbr></span>
        <strong>{demo.india.score}</strong> <small>({demo.india.overs} ov)</small>
      </div>
      <span className="versus">vs</span>
      <div><span className="team"><AustraliaFlag/> <abbr title="Australia">AUS</abbr></span>
        <strong>{demo.australia.score}</strong> <small>({demo.australia.overs} ov)</small>
      </div>
    </div>
    <div><span className="metric" title="Current run rate">CRR</span><strong>{demo.runRate}</strong></div>
    <div><span className="metric">Last 6 balls</span>
      <ol className="balls flex">{demo.deliveries.map((ball, i) => <li key={i} data-ball={ball}>{ball}</li>)}</ol>
    </div>
    <p className="equation">{demo.summary}</p>
    {!detail && <Link className="button outline-action" to="/match/demo">View Match <ArrowRight size={17}/></Link>}
  </section>
}
