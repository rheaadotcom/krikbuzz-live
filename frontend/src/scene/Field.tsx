import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import { Group, MathUtils, PlaneGeometry, SRGBColorSpace, Vector2 } from 'three'
import { pigment } from './palette'
import Ball from './Ball'

// Project the stadium plate over a curved grandstand and a receding outfield.
// A shared horizon edge keeps the two surfaces joined during camera moves.
function Ground({mobile}: {mobile: boolean}) {
  const map = useTexture('/scene/ground.webp')
  const surface = useMemo(() => {
    const geometry = new PlaneGeometry(1, 1, 16, 32)
    const {position, uv} = geometry.attributes
    for (let i = 0; i < position.count; ++i) {
      const x = position.getX(i)
      const y = position.getY(i)
      const grass = Math.max(0, -y-.28125)
      position.setZ(i, -1.1 + x*x*1.2 + grass*4)
    }
    for (let i = 0; i < uv.count; ++i) {
      if (mobile) uv.setX(i, (uv.getX(i)+.8*.99)/1.8)
    }
    return geometry
  }, [mobile])
  return <mesh geometry={surface}>
    <meshBasicMaterial map={map} map-colorSpace={SRGBColorSpace} toneMapped={false} />
  </mesh>
}

function Scene({ stop }: {stop: () => void}) {
  const {width, height} = useThree(s => s.size)
  const gl = useThree(s => s.gl)
  const mobile = width < 760
  const radius = mobile ? 91 : Math.min(width*.33, height*.51)*.44
  const ball = useRef<Group>(null)
  const cursor = useMemo(() => new Vector2(), [])
  const time = useRef(0)
  const slow = useRef(0)
  const scroll = useRef(0)
  useEffect(() => {
    function move(e: PointerEvent) {
      if (e.pointerType === 'mouse') cursor.set(2*e.clientX/innerWidth-1, 1-2*e.clientY/innerHeight)
    }
    window.addEventListener('pointermove', move)
    gl.domElement.addEventListener('webglcontextlost', stop)
    return () => {
      window.removeEventListener('pointermove', move)
      gl.domElement.removeEventListener('webglcontextlost', stop)
    }
  }, [cursor, gl, stop])
  useFrame(({camera}, delta) => {
    if (delta > .085) slow.current++
    else slow.current = Math.max(0, slow.current - 1)
    if (slow.current > 30) return stop()
    const dt = Math.min(delta,.05)
    const t = time.current += dt
    const progress = scroll.current = MathUtils.damp(scroll.current, MathUtils.clamp(scrollY/height, 0, 1), 8, dt)
    camera.rotation.y = MathUtils.damp(camera.rotation.y, .006*cursor.x+.001*Math.sin(t), 4, dt)
    camera.rotation.x = MathUtils.damp(camera.rotation.x, -.005*cursor.y+.003*progress, 4, dt)
    const b = ball.current!
    b.rotation.set(.265 + camera.rotation.x*24 + .07*Math.sin(t*.65), t*.16 + progress*1.8,
      .86 + .095*Math.sin(t*.75) + camera.rotation.y*18 - progress*.55, 'ZXY')
    b.position.y = (mobile ? height/2-191 : height*.065) + radius*(.035*Math.sin(t*1.1) - progress*.24)
    b.scale.setScalar(radius * (1 + progress*.12))
  })
  return <>
    <group scale={[width*1.035, height*1.035, height]}>
      <Ground mobile={mobile} />
    </group>
    <hemisphereLight args={[pigment('paper'), pigment('stadium-fill'), .48]} />
    <directionalLight position={[-5,6,3]} intensity={3.1} color={pigment('stadium-key')} />
    <directionalLight position={[4,3,-5]} intensity={5.2} color={pigment('stadium-light')} />
    <directionalLight position={[-1,-.25,-6]} intensity={.42} color={pigment('accent')} />
    <group ref={ball} position={[width*(mobile ? .055 : .255),0,radius*1.2]} scale={radius}>
      <Ball mobile={mobile} />
    </group>
  </>
}

export default function Field({active, stop}: {active: boolean, stop: () => void}) {
  return <Canvas orthographic camera={{position: [0,0,1000], far: 10000}}
    gl={{alpha:true, antialias:true, powerPreference:'low-power'}}
    dpr={[1,1.25]} frameloop={active?'always':'never'}>
    <Scene stop={stop} />
  </Canvas>
}
