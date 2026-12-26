import { Component, lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Box, RotateCcw, Scan, View } from 'lucide-react'
import type { BallDelivery } from '../live/types'
import { drawOval, markers, shot, type Point } from './oval'
import './pitch.css'

const Scene = lazy(() => import('./PitchScene'))

class PitchBoundary extends Component<{children: ReactNode, stop: () => void}> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.stop() }
  render() { return this.state.failed ? null : this.props.children }
}

function Diagram({ delivery, ground }: { delivery: BallDelivery, ground: HTMLCanvasElement }) {
  const image = useMemo(() => ground.toDataURL(), [ground])
  const { points, color, highlight } = shot(delivery)
  const project = ([x, y, z]: Point) => [x, z * .6 - y * .8]
  const [x, y] = project(points.at(-1)!)
  return <svg viewBox="-77 -43 154 86" width="100%" height="100%" aria-hidden="true">
    <image href={image} x="-96" y="-57.6" width="192" height="115.2" preserveAspectRatio="none"/>
    {markers.map(([mx,mz], i) => <circle key={i} cx={mx} cy={mz*.6 - 1} r="1.15"
      fill={i < 2 ? '#348cff' : '#ffca31'} stroke="white" strokeWidth=".3"/>)}
    {[-11,11].map(z => <path key={z} transform={`translate(0 ${z*.6})`}
      d="M-.5 0v-1.6h1V0M0 0v-1.6" stroke="white" strokeWidth=".28"/>)}
    <polyline points={points.map(p => project(p).join(',')).join(' ')} fill="none" stroke={color} strokeWidth=".65"/>
    <circle cx={x} cy={y} r="1.1" fill="white"/>
    <circle cx={x} cy={y} r={highlight ? 5 : 2.3} fill="none" stroke={color} strokeWidth=".55"/>
  </svg>
}

export default function Pitch({ delivery }: { delivery?: BallDelivery }) {
  const [ground] = useState(drawOval)
  const [enabled, setEnabled] = useState(false)
  const [view, setView] = useState(0)
  const [replay, setReplay] = useState(0)
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)')
    function check() {
      const gl = !query.matches && document.createElement('canvas').getContext('webgl2')
      setEnabled(!!gl)
      if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
    check()
    query.addEventListener('change', check)
    return () => query.removeEventListener('change', check)
  }, [])
  const stop = () => setEnabled(false)
  if (!delivery) return <section className="kb-pitch" aria-label="Pitch view">
    <div className="kb-pitch-bar"><Box size={19} color="var(--accent)"/><h2>Pitch view</h2></div>
    <div className="kb-pitch-field"><img src={ground.toDataURL()} alt="Simulated cricket pitch" className="w-full h-full object-contain"/></div>
    <div className="kb-pitch-caption">Waiting for the opening delivery</div>
  </section>
  const diagram = <Diagram delivery={delivery} ground={ground}/>
  const result = delivery.kind === 'wicket' ? 'Wicket' : delivery.kind === 'dot' ? 'Dot ball'
    : delivery.kind === 'wide' ? 'Wide' : delivery.kind === 'no-ball' ? 'No-ball'
    : delivery.batterRuns + (delivery.batterRuns === 1 ? ' run' : ' runs')
  return <section className="kb-pitch" aria-label="Pitch view">
    <div className="kb-pitch-bar">
      <Box size={19} color="var(--accent)" aria-hidden="true"/>
      <h2>Pitch view</h2>
      {enabled ? <>
        <button title="Replay delivery" aria-label="Replay delivery" onClick={() => setReplay(r => r + 1)}><RotateCcw size={17}/></button>
        <button title="Change camera" aria-label="Change camera" onClick={() => setView(v => (v + 1) % 3)}><View size={18}/></button>
        <button title="Reset camera" aria-label="Reset camera" onClick={() => setView(0)}><Scan size={17}/></button>
      </> : <span>2D</span>}
    </div>
    <div className="kb-pitch-field" role="img" aria-label={`Simulated trajectory for delivery ${delivery.sequence}, ${result}`}>
      {enabled ? <PitchBoundary stop={stop}><Suspense fallback={diagram}>
        <Scene {...{ delivery, ground, view, replay, stop }}/>
      </Suspense></PitchBoundary> : diagram}
    </div>
    <div className="kb-pitch-caption">
      <span>Illustrative simulation</span>
      <strong style={{ color: shot(delivery).color }}>#{delivery.sequence} · {result}</strong>
    </div>
  </section>
}
