export const range = (min: number, max: number) => min + Math.random() * (max - min)
export const clamp = (value: number) => Math.max(0, Math.min(1, value))
export const smooth = (value: number) => {
  const t = clamp(value)
  return t * t * (3 - 2 * t)
}

const radians = Math.PI / 180
const sharedAngle = -18 * radians
const shallowestAngle = -6.5 * radians

export function rightwardFlight(width: number, x: number, y: number, top: number, variation = 0, padding = 14) {
  const edge = width + padding
  const rise = Math.max(1, y - top)
  const startX = Math.max(x, edge - rise / Math.tan(-shallowestAngle))
  const run = edge - startX
  const angle = Math.max(sharedAngle + variation * radians, -Math.atan2(rise, run))
  const dx = Math.cos(angle)
  return { x: startX, y, dx, dy: Math.sin(angle), exitDistance: run / dx }
}

export const trailHasExited = (x: number, length: number, dx: number, width: number, padding: number) =>
  x - length * dx >= width + padding

export interface Meteor {
  born: number
  startX: number
  startY: number
  dx: number
  dy: number
  speed: number
  flicker: number
  length: number
  brightness: number
  depth: number
  tint: 'silver' | 'warm' | 'blue'
}

export interface MeteorFrame {
  x: number
  y: number
  length: number
  light: number
  head: number
}

export function makeMeteor(now: number, width: number, openSky: number, first: boolean, region?: number): Meteor {
  const accent = first || Math.random() < (region === undefined ? .27 : .52)
  const x = width * (first ? .54 : region ?? range(.07, .84))
  const variation = first ? 4 : range(-10, 10)
  const top = Math.min(15, openSky * .25)
  const preferredY = openSky * (first ? .53 : range(.20, .85))
  const rise = (width + 14 - x) * Math.tan(-(sharedAngle + variation * radians))
  const y = Math.min(openSky - 3, Math.max(preferredY, top + rise * range(.74, 1.12)))
  const route = rightwardFlight(width, x, y, top, variation)
  const reach = Math.hypot(width, openSky)
  const brightness = accent ? range(.83, 1) : range(region === undefined ? .41 : .57, .74)

  return {
    born: now,
    startX: route.x,
    startY: route.y,
    dx: route.dx,
    dy: route.dy,
    speed: Math.max(105 + width * .21, route.exitDistance / (accent ? range(.64, 1.10) : range(.52, .96))),
    flicker: range(2.1, 5.8),
    length: Math.min(reach * (accent ? range(.14, .22) : range(.075, .16)), route.exitDistance * .78 + 25),
    brightness,
    depth: accent ? 1.2 : range(.48, .95),
    tint: ['silver', 'warm', 'blue'][Math.floor(Math.random() * 3)] as Meteor['tint'],
  }
}

export function sampleMeteor(meteor: Meteor, now: number, width: number): MeteorFrame | undefined {
  const age = now - meteor.born
  const distance = meteor.speed * age
  const length = Math.min(distance, meteor.length)
  const x = meteor.startX + distance * meteor.dx
  if (trailHasExited(x, length, meteor.dx, width, 14)) return
  const light = meteor.brightness * smooth(age / .10) * (.93 + .07 * Math.sin(age * meteor.flicker))
  return {
    x,
    y: meteor.startY + distance * meteor.dy,
    length,
    light,
    head: light,
  }
}

const palettes = {
  silver: { haze: '146, 179, 230', edge: '188, 213, 248', core: '241, 247, 255', width: 1, radius: 11 },
  warm: { haze: '211, 197, 176', edge: '242, 232, 214', core: '255, 250, 238', width: 1, radius: 11 },
  blue: { haze: '137, 177, 228', edge: '188, 215, 250', core: '229, 242, 255', width: 1, radius: 11 },
  gold: { haze: '241, 192, 125', edge: '255, 224, 174', core: '255, 251, 235', width: 3.5, radius: 65 },
}

type GlowColor = keyof typeof palettes

export function drawGlow(ctx: CanvasRenderingContext2D, x: number, y: number, light: number, color: GlowColor, size = 1) {
  if (light < .01) return
  const palette = palettes[color]
  const radius = palette.radius * size
  const glow = ctx.createRadialGradient(x, y, 0, x, y, radius)
  glow.addColorStop(0, `rgba(${palette.core}, ${light})`)
  glow.addColorStop(.105, `rgba(${palette.core}, ${light * .87})`)
  glow.addColorStop(.24, `rgba(${palette.edge}, ${light * .37})`)
  glow.addColorStop(.53, `rgba(${palette.haze}, ${light * .13})`)
  glow.addColorStop(1, `rgba(${palette.haze}, 0)`)
  ctx.fillStyle = glow
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
}

export function drawStreak(ctx: CanvasRenderingContext2D, frame: MeteorFrame, dx: number, dy: number, color: GlowColor, depth = 1) {
  const { x, y, length, light, head } = frame
  if (light < .006) return
  const palette = palettes[color]
  const tailX = x - dx * length
  const tailY = y - dy * length
  const normalX = -dy
  const normalY = dx

  function trail(thickness: number, tint: string, opacity: number) {
    const gradient = ctx.createLinearGradient(tailX, tailY, x, y)
    gradient.addColorStop(0, `rgba(${tint}, 0)`)
    gradient.addColorStop(.38, `rgba(${tint}, ${opacity * .16})`)
    gradient.addColorStop(.8, `rgba(${tint}, ${opacity * .49})`)
    gradient.addColorStop(1, `rgba(${tint}, ${opacity})`)
    const half = thickness * palette.width * depth
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.moveTo(tailX, tailY)
    ctx.quadraticCurveTo(x - dx * length * .30 + normalX * half * .30,
      y - dy * length * .30 + normalY * half * .30, x + normalX * half, y + normalY * half)
    ctx.lineTo(x + dx * half * .48, y + dy * half * .48)
    ctx.lineTo(x - normalX * half, y - normalY * half)
    ctx.quadraticCurveTo(x - dx * length * .30 - normalX * half * .30,
      y - dy * length * .30 - normalY * half * .30, tailX, tailY)
    ctx.fill()
  }

  if (length >= 1) {
    ctx.save()
    if (color === 'gold') ctx.filter = 'blur(5px)'
    trail(5.5, palette.haze, light * .16)
    if (color === 'gold') ctx.filter = 'blur(2px)'
    trail(2.45, palette.edge, light * .35)
    ctx.filter = 'none'
    trail(.78, palette.core, light * .97)
    ctx.restore()
  }
  drawGlow(ctx, x, y, head, color, depth)
}
