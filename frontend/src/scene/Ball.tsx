import { pigment } from './palette'
import { useEffect, useMemo } from 'react'
import { CanvasTexture, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D, RepeatWrapping, SphereGeometry, SRGBColorSpace } from 'three'

// The grain and the recessed stitch holes affect both colour and specular highlights.
function leather() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const ctx = canvas.getContext('2d')!
  let seed = 27
  // One deterministic pass, with deeper pores scattered through the fine grain.
  const image = ctx.createImageData(canvas.width, canvas.height)
  const pixels = new Uint32Array(image.data.buffer)
  for (let i = 0; i < pixels.length; i++) {
    seed = Math.imul(seed, 1664525) + 1013904223
    const grain = 206 + (seed >>> 27) - ((seed & 0xf000) === 0 ? 46 : 0)
    pixels[i] = 0xff000000 | grain * 0x010101
  }
  ctx.putImageData(image, 0, 0)
  ctx.scale(.5,.5)
  const shadow = ctx.createLinearGradient(0, 462, 0, 562)
  const crease = pigment('ball-crease')
  const stitch = pigment('ball-stitch')
  shadow.addColorStop(0, crease+'00')
  shadow.addColorStop(.5, crease+'7d')
  shadow.addColorStop(1, crease+'00')
  ctx.fillStyle = shadow
  ctx.fillRect(0,462,2048,100)
  for (const row of [-3,-2,-1,1,2,3]) {
    const y = 512 + row * 12
    ctx.fillStyle = crease+'90'
    ctx.fillRect(0, y-4, 2048, 8)
    for (let i=0; i<80; i++) {
      ctx.beginPath()
      ctx.arc(i*25.6, y, 5, 0, Math.PI*2)
      ctx.fillStyle = stitch
      ctx.fill()
    }
  }
  ctx.fillStyle = stitch
  ctx.fillRect(0, 509, 2048, 6)
  ctx.fillStyle = crease+'69'
  for (const x of [512,1536]) ctx.fillRect(x, 0, 3, 1024)
  const map = new CanvasTexture(canvas)
  map.wrapS = RepeatWrapping
  map.colorSpace = SRGBColorSpace
  return map
}

function seam(mobile: boolean) {
  const thread = new SphereGeometry(1, mobile ? 5 : 7, 4)
  const cotton = new MeshStandardMaterial({color: pigment('ball-thread'), roughness: .83})
  const mesh = new InstancedMesh(thread, cotton, 480)
  const stitch = new Object3D()
  const tilt = new Matrix4()
  let n = 0
  for (const row of [-3,-2,-1,1,2,3]) {
    const latitude = row * Math.PI * 12/1024
    for (let i=0; i<80; i++) {
      stitch.position.set(0, Math.sin(latitude), Math.cos(latitude)+.002)
      stitch.scale.set(.040,.012,.016)
      stitch.rotation.set(-latitude, 0, Math.sign(row)*.19)
      stitch.updateMatrix()
      tilt.makeRotationY((i+.5)*Math.PI/40)
      mesh.setMatrixAt(n++, tilt.multiply(stitch.matrix))
    }
  }
  return mesh
}

export default function Ball({mobile}: {mobile: boolean}) {
  const map = useMemo(() => leather(), [])
  const stitches = useMemo(() => seam(mobile), [mobile])
  useEffect(() => () => map.dispose(), [map])
  useEffect(() => () => {
    stitches.dispose()
    stitches.geometry.dispose()
    stitches.material.dispose()
  }, [stitches])

  return <>
    <mesh>
      <sphereGeometry args={[1, mobile ? 56 : 80, mobile ? 36 : 52]} />
      <meshStandardMaterial color={pigment('ball-leather')} map={map} bumpMap={map} bumpScale={mobile ? .43 : .84}
        roughness={.42} metalness={.018} />
    </mesh>
    <primitive object={stitches} />
    {[-.008,.008].map(y => <mesh key={y} rotation-x={Math.PI/2} position-y={y}>
      <torusGeometry args={[1, .01, 5, mobile ? 64 : 96]} />
      <meshStandardMaterial color={pigment('ball-seam')} roughness={.35} />
    </mesh>)}
  </>
}
