import type { BallDelivery } from '../live/types'

export const markers = [
  [-3, 11], [3, -10], [0, -15], [0, 17], [12, 19], [27, -9], [-23, 11],
  [-44, -23], [20, -48], [49, 16], [-34, 39], [9, 51], [-18, -22],
]

// One procedural ground texture doubles as the static diagram's base layer.
export function drawOval() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1536
  const ctx = canvas.getContext('2d')!
  ctx.translate(768, 768)
  ctx.scale(8, 8)
  function ring(radius: number, color: string, width: number) {
    ctx.beginPath()
    ctx.arc(0, 0, radius, 0, 2 * Math.PI)
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  }
  ctx.fillStyle = '#0b1511'
  ctx.fillRect(-96, -96, 192, 192)
  for (let row = 0; row < 16; row++) {
    ctx.setLineDash([.3, .36 + row * .03])
    ring(70 + row, ['#344541', '#283c39', '#627967'][row % 3], .62)
  }
  ctx.setLineDash([9, .4])
  ring(68, '#54706a', 1.6)
  ctx.setLineDash([9, 28.6])
  ring(68, '#bcf238', 1.6)
  ctx.setLineDash([])
  ctx.save()
  ctx.beginPath()
  ctx.arc(0, 0, 66, 0, Math.PI * 2)
  ctx.clip()
  const light = ctx.createRadialGradient(-6, -6, 5, 0, 0, 70)
  light.addColorStop(0, '#579153')
  light.addColorStop(.77, '#2a703d')
  light.addColorStop(1, '#123f2b')
  ctx.fillStyle = light
  ctx.fillRect(-66, -66, 132, 132)
  ctx.fillStyle = '#062e2340'
  for (let x = -63; x <= 66; x += 14) ctx.fillRect(x, -66, 7, 132)
  ctx.restore()
  ring(62, '#f4ffdc', .47)
  ctx.setLineDash([1.4, 1.2])
  ring(30, '#efffd995', .35)
  ctx.setLineDash([])
  ctx.fillStyle = '#b8ae6b65'
  ctx.fillRect(-6.5, -14, 13, 28)
  ctx.fillStyle = '#d1b67d'
  ctx.fillRect(-2.35, -13, 4.7, 26)
  ctx.fillStyle = '#fff9df'
  for (const sign of [-1, 1]) {
    ctx.fillRect(-2.7, sign * 9, 5.4, .28)
    ctx.fillRect(-2, sign * 11, 4, .28)
    for (const side of [-1, 1]) ctx.fillRect(side * 1.9, sign * 9, .24, sign * 3.5)
  }
  ctx.fillStyle = '#08221577'
  for (const [x, z] of markers) {
    ctx.beginPath()
    ctx.ellipse(x + .8, z + .6, 2, .85, .6, 0, Math.PI * 2)
    ctx.fill()
  }
  return canvas
}

export type Point = [number, number, number]

export function shot({ sequence, batterRuns: runs, kind }: BallDelivery) {
  const wicket = kind === 'wicket'
  if (kind === 'wide' || kind === 'no-ball') {
    const line = kind === 'wide' ? 3.6 : .35
    const points: Point[] = [[0, 2.5, -14], [line * .75, .25, 4], [line, 1.6, 10], [line, 1.75, 16]]
    return { points, color: '#72c6ff', highlight: false }
  }
  const angle = Math.sin(sequence * 1.7) * 1.15
  const distance = wicket ? 0 : runs === 0 ? 9 : runs >= 4 ? 64 : 22 + runs * 9
  const x = distance * Math.cos(angle) * (sequence % 2 ? -1 : 1)
  const z = distance * Math.sin(angle)
  const points: Point[] = [[0, 2.5, -14], [0, .25, 4], [0, 1.6, 10]]
  if (wicket) points.push([0, .8, 11])
  else for (let i = 1; i <= 40; i++) {
    const t = i / 40
    const height = runs === 6 ? 21 : runs === 4 ? 1 : runs === 0 ? .5 : 2.5
    points.push([x*t, 1.6 - t + 4*height*t*(1-t), 10 + (z-10)*t])
  }
  const color = wicket ? '#ff4545' : runs >= 4 ? '#c5f82a' : '#fff392'
  return { points, color, highlight: wicket || runs >= 4 }
}
