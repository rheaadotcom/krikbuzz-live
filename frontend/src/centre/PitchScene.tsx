import { useEffect, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Line, OrthographicCamera } from '@react-three/drei'
import { SRGBColorSpace, type Mesh } from 'three'
import type { BallDelivery } from '../live/types'
import { markers, shot } from './oval'

type Props = {
  delivery: BallDelivery
  ground: HTMLCanvasElement
  replay: number
  view: number
  stop: () => void
}

function Trajectory({ delivery }: Pick<Props, 'delivery'>) {
  const { points, color, highlight } = shot(delivery)
  const end = points.at(-1)!
  const ball = useRef<Mesh>(null)
  const time = useRef(0)
  useFrame(({ invalidate }, delta) => {
    time.current += Math.min(delta, .05)
    const t = time.current
    const duration = delivery.kind === 'wicket' ? .1 : delivery.kind === 'dot' ? .4 : 1.1
    const progress = t < .55 ? t / .55 * 2 : 2 + Math.min(1, (t-.55)/duration) * (points.length-3)
    const i = Math.floor(progress)
    const a = points[i], b = points[i+1] ?? a
    const f = progress - i
    ball.current!.position.set(a[0]+(b[0]-a[0])*f, a[1]+(b[1]-a[1])*f, a[2]+(b[2]-a[2])*f)
    if (progress < points.length - 1) invalidate()
  })
  return <>
    <Line points={points} color={color} lineWidth={7} opacity={.22} transparent depthWrite={false}/>
    <Line points={points} color={color} lineWidth={2.3}/>
    <mesh ref={ball}><sphereGeometry args={[1.1,12,8]}/><meshBasicMaterial color="white"/></mesh>
    <group position={[end[0], .2, end[2]]} rotation={[-Math.PI/2,0,0]}>
      <mesh><ringGeometry args={[2,2.65,40]}/><meshBasicMaterial color={color}/></mesh>
      {highlight && <mesh><ringGeometry args={[4.5,5.2,40]}/><meshBasicMaterial color={color}/></mesh>}
    </group>
  </>
}

function Oval({ delivery, ground, view, replay, stop }: Props) {
  const { size, gl } = useThree()
  useEffect(() => {
    gl.domElement.addEventListener('webglcontextlost', stop)
    return () => gl.domElement.removeEventListener('webglcontextlost', stop)
  }, [gl, stop])
  const elevation = view === 1 ? .98 : Math.min(.72, Math.max(.4, size.height/size.width))
  const angle = [.38,0,-1.18][view]
  const distance = Math.sqrt(1-elevation**2) * 180
  const zoom = Math.min(size.width/144, size.height/(144*elevation)) * (view === 2 ? 1.45 : 1)
  return <>
    <OrthographicCamera makeDefault zoom={zoom}
      position={[Math.sin(angle)*distance, elevation*180, Math.cos(angle)*distance]}
      onUpdate={camera => camera.lookAt(0,0,0)}/>
    <hemisphereLight intensity={2.4}/>
    <directionalLight position={[-10,20,8]} intensity={2}/>
    <mesh rotation={[-Math.PI/2,0,0]}>
      <planeGeometry args={[192,192]}/>
      <meshBasicMaterial toneMapped={false}>
        <canvasTexture attach="map" args={[ground]} colorSpace={SRGBColorSpace}/>
      </meshBasicMaterial>
    </mesh>
    {markers.map(([x,z], i) => <group key={i} position={[x,0,z]}>
      <mesh position={[0,1.2,0]}><cylinderGeometry args={[1.12,.62,2.4,10]}/>
        <meshStandardMaterial color={i < 2 ? '#278aff' : '#ffc32a'}/></mesh>
      <mesh position={[0,2.9,0]}><sphereGeometry args={[.72,10,8]}/>
        <meshStandardMaterial color="#fff9e4"/></mesh>
    </group>)}
    {[-11,11].map(z => <group key={z} position={[0,0,z]}>
      {[-.55,0,.55].map(x => <mesh key={x} position={[x,1,0]}>
        <boxGeometry args={[.23,2,.24]}/><meshBasicMaterial color="white"/>
      </mesh>)}
      <mesh position={[0,2,0]}><boxGeometry args={[1.45,.18,.22]}/><meshBasicMaterial color="white"/></mesh>
    </group>)}
    <Trajectory key={delivery.id + '-' + replay} delivery={delivery}/>
  </>
}

export default function PitchScene(props: Props) {
  return <Canvas orthographic frameloop="demand" dpr={[1,1.5]}
    gl={{ antialias: true, powerPreference:'low-power' }}>
    <Oval {...props}/>
  </Canvas>
}
