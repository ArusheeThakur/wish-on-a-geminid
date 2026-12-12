export const range = (min: number, max: number) => min + Math.random() * (max - min)
export const clamp = (value: number) => Math.max(0, Math.min(1, value))
export const smooth = (value: number) => {
  const t = clamp(value)
  return t * t * (3 - 2 * t)
}

export interface Meteor {
  born: number
  startX: number
  startY: number
  dx: number
  dy: number
  duration: number
  travel: number
  length: number
  brightness: number
  reflects: boolean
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
  const startX = width * (first ? .87 : region ?? range(.12, .95))
  const startY = openSky * (first ? .29 : range(.10, .59))
  const radiantX = width * (first ? .99 : range(.74, .99))
  const radiantY = -openSky * range(.08, .37)
  const angle = Math.atan2(startY - radiantY, startX - radiantX) + (first ? .19 : range(-.12, .13))
  const dx = Math.cos(angle)
  const dy = Math.sin(angle)
  const reach = Math.hypot(width, openSky)
  const travel = Math.min(reach * (accent ? range(.19, .33) : range(.105, .25)),
    (openSky - startY) / Math.max(.01, dy))
  const brightness = accent ? range(.83, 1) : range(region === undefined ? .41 : .57, .74)

  return {
    born: now,
    startX,
    startY,
    dx,
    dy,
    duration: accent ? range(.67, .98) : range(.47, .77),
    travel,
    length: reach * (accent ? range(.16, .23) : range(.08, .16)),
    brightness,
    reflects: accent,
  }
}

export function sampleMeteor(meteor: Meteor, now: number): MeteorFrame | undefined {
  const age = now - meteor.born
  const progress = clamp(age / meteor.duration)
  const afterglow = clamp((age - meteor.duration) / .57)
  if (afterglow === 1) return

  const distance = meteor.travel * (.32 * progress + .68 * progress ** 1.47)
  const light = meteor.brightness * smooth(age / .15) * (1 - afterglow) ** 2.3
  const head = light * (1 - smooth((progress - .73) / .27))
  return {
    x: meteor.startX + distance * meteor.dx,
    y: meteor.startY + distance * meteor.dy,
    length: Math.min(distance, meteor.length) * (1 - .22 * afterglow),
    light,
    head,
  }
}

const palettes = {
  silver: { haze: '146, 179, 230', edge: '188, 213, 248', core: '241, 247, 255', width: 1, radius: 11 },
  gold: { haze: '255, 171, 87', edge: '255, 209, 147', core: '255, 247, 223', width: 2.15, radius: 36 },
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

export function drawStreak(ctx: CanvasRenderingContext2D, frame: MeteorFrame, dx: number, dy: number, color: GlowColor) {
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
    const half = thickness * palette.width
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
    trail(5.5, palette.haze, light * .16)
    trail(2.45, palette.edge, light * .35)
    trail(.78, palette.core, light * .97)
  }
  drawGlow(ctx, x, y, head, color)
}
