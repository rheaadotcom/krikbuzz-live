import { useEffect, useMemo } from 'react'
import { CanvasTexture, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D, RepeatWrapping, SphereGeometry, SRGBColorSpace } from 'three'

// The grain and the recessed stitch holes affect both colour and specular highlights.
function leather() {
  const canvas = document.createElement('canvas')
  canvas.width = 2048
  canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  let seed = 27
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const image = ctx.createImageData(2048, 1024)
  for (let i = 0; i < image.data.length; i += 4) {
    const v = 190 + random() * 65
    image.data.set([v, v, v, 255], i)
  }
  ctx.putImageData(image, 0, 0)
  for (let i = 0; i < 80000; i++) {
    ctx.fillStyle = 'rgba(20,10,5,0.16)'
    ctx.beginPath()
    ctx.ellipse(random()*2048, random()*1024, random()*4, random()*2, random()*3, 0, Math.PI*2)
    ctx.fill()
  }
  for (const row of [-3,-2,-1,1,2,3]) {
    const y = 512 + row * 12
    ctx.fillStyle = '#14060160'
    ctx.fillRect(0, y-4, 2048, 8)
    for (let i=0; i<80; i++) {
      ctx.beginPath()
      ctx.arc(i*25.6, y, 5, 0, Math.PI*2)
      ctx.fillStyle = '#280b09'
      ctx.fill()
    }
  }
  ctx.fillStyle = '#380903'
  ctx.fillRect(0, 509, 2048, 6)
  ctx.fillStyle = '#16030188'
  for (const x of [512,1536]) ctx.fillRect(x, 0, 3, 1024)
  const map = new CanvasTexture(canvas)
  map.wrapS = RepeatWrapping
  map.colorSpace = SRGBColorSpace
  return map
}

function seam() {
  const thread = new SphereGeometry(1, 10, 6)
  const cotton = new MeshStandardMaterial({color: '#fff1cb', roughness: .74})
  const mesh = new InstancedMesh(thread, cotton, 480)
  const stitch = new Object3D()
  const tilt = new Matrix4()
  let n = 0
  for (const row of [-3,-2,-1,1,2,3]) {
    const latitude = row * Math.PI * 12/1024
    for (let i=0; i<80; i++) {
      stitch.position.set(0, Math.sin(latitude), Math.cos(latitude)+.002)
      stitch.scale.set(.039,.011,.014)
      stitch.rotation.set(-latitude, 0, Math.sign(row)*.14)
      stitch.updateMatrix()
      tilt.makeRotationY((i+.5)*Math.PI/40)
      mesh.setMatrixAt(n++, tilt.multiply(stitch.matrix))
    }
  }
  return mesh
}

export default function Ball() {
  const map = useMemo(() => leather(), [])
  const stitches = useMemo(() => seam(), [])
  useEffect(() => () => {
    map.dispose()
    stitches.dispose()
    stitches.geometry.dispose()
    stitches.material.dispose()
  }, [map, stitches])

  return <>
    <mesh>
      <sphereGeometry args={[1, 96, 64]} />
      <meshStandardMaterial color="#dc1610" map={map} bumpMap={map} bumpScale={.6}
        roughness={.33} metalness={.09} />
    </mesh>
    <primitive object={stitches} />
    {[-.008,.008].map(y => <mesh key={y} rotation-x={Math.PI/2} position-y={y}>
      <torusGeometry args={[1, .009, 8, 128]} />
      <meshStandardMaterial color="#9a1005" roughness={.35} />
    </mesh>)}
  </>
}

