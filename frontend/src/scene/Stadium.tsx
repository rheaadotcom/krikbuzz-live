import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import './stadium.css'

const Field = lazy(() => import('./Field'))

class SceneBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? null : this.props.children }
}

export default function Stadium() {
  const host = useRef<HTMLDivElement>(null)
  const [enabled, setEnabled] = useState(false)
  const [active, setActive] = useState(false)

  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const device = navigator as Navigator & { deviceMemory?: number, connection?: { saveData?: boolean } }
    function check() {
      if (motion.matches || device.connection?.saveData || (device.deviceMemory ?? 8) <= 2 ||
          (navigator.hardwareConcurrency || 4) < 3) return setEnabled(false)
      const gl = document.createElement('canvas').getContext('webgl2')
      setEnabled(!!gl)
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
    }
    let visible = false
    const update = () => setActive(visible && !document.hidden)
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      update()
    })
    observer.observe(host.current!)
    document.addEventListener('visibilitychange', update)
    motion.addEventListener('change', check)
    check()
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', update)
      motion.removeEventListener('change', check)
    }
  }, [])

  return <div className="stadium" aria-hidden="true">
    <div ref={host} className="stadium-view">
      <div className="stadium-ball" />
      {enabled && <SceneBoundary>
        <Suspense fallback={null}><Field active={active} stop={() => setEnabled(false)} /></Suspense>
      </SceneBoundary>}
    </div>
  </div>
}
