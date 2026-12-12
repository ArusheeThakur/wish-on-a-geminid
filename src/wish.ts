import { clamp, drawGlow, drawStreak, range, smooth } from './meteor'
import type { Reflection } from './scene'

interface Particle {
  x: number
  y: number
  driftX: number
  lift: number
  delay: number
  curl: number
  size: number
  light: number
}

function sampleWish(echo: HTMLElement, limit: number): Particle[] {
  const text = echo.firstChild
  if (!(text instanceof Text)) return []
  const rect = echo.getBoundingClientRect()
  const style = getComputedStyle(echo)
  const raster = document.createElement('canvas')
  const ctx = raster.getContext('2d', { willReadFrequently: true })
  if (!ctx || rect.width <= 0 || rect.height <= 0) return []
  const ratio = 2
  raster.width = Math.ceil(rect.width * ratio)
  raster.height = Math.ceil(rect.height * ratio)
  ctx.scale(ratio, ratio)
  ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  ctx.direction = style.direction === 'rtl' ? 'rtl' : 'ltr'
  ctx.textAlign = 'left'

  // Let the DOM identify the wrapped lines so their position survives the canvas handoff.
  const rangeRect = document.createRange()
  const lines = new Map<number, { left: number; start: number; end: number }>()
  for (const { 0: segment, index } of text.data.matchAll(/./gu)) {
    rangeRect.setStart(text, index)
    rangeRect.setEnd(text, index + segment.length)
    const glyph = rangeRect.getBoundingClientRect()
    const line = lines.get(glyph.top)
    if (line) {
      line.left = Math.min(line.left, glyph.left)
      line.end = index + segment.length
    } else {
      lines.set(glyph.top, { left: glyph.left, start: index, end: index + segment.length })
    }
  }
  const metrics = ctx.measureText('Ag')
  const lineHeight = parseFloat(style.lineHeight)
  const ascent = metrics.fontBoundingBoxAscent ?? parseFloat(style.fontSize) * .8
  const descent = metrics.fontBoundingBoxDescent ?? parseFloat(style.fontSize) * .2
  const baseline = (lineHeight + ascent - descent) / 2
  const firstBaseline = parseFloat(style.paddingTop) + baseline
  const firstLine = Math.min(...lines.keys())
  for (const [top, line] of lines) {
    ctx.fillText(text.data.slice(line.start, line.end), line.left - rect.left, firstBaseline + top - firstLine)
  }

  const { data } = ctx.getImageData(0, 0, raster.width, raster.height)
  const points: [number, number, number][] = []
  for (let y = 1; y < raster.height; y += 3) {
    for (let x = 1 + (y % 2); x < raster.width; x += 3) {
      const alpha = data[(y * raster.width + x) * 4 + 3]
      if (alpha > 80) points.push([x / ratio, y / ratio, alpha / 255])
    }
  }

  const stride = Math.max(1, points.length / limit)
  const particles: Particle[] = []
  for (let index = 0; index < points.length; index += stride) {
    const [x, y, coverage] = points[Math.floor(index)]
    particles.push({
      x: x + rect.left,
      y: y + rect.top,
      driftX: range(-30, 100),
      lift: range(19, 132),
      delay: range(0, .52) + .12 * x / rect.width,
      curl: range(-48, 48),
      size: range(.82, 1.8),
      light: coverage * range(.67, 1),
    })
  }
  return particles
}

function makeDustSprite() {
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 24
  const ctx = sprite.getContext('2d')!
  const glow = ctx.createRadialGradient(12, 12, 0, 12, 12, 12)
  glow.addColorStop(0, '#fff6d9')
  glow.addColorStop(.21, 'rgba(255, 226, 175, .91)')
  glow.addColorStop(.41, 'rgba(254, 181, 117, .4)')
  glow.addColorStop(1, 'rgba(243, 153, 77, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, 24, 24)
  return sprite
}

interface WishEvents {
  reflect: (reflection?: Reflection) => void
  respond: () => void
  finish: () => void
}

export function playWish(canvas: HTMLCanvasElement, echo: HTMLElement, motion: MediaQueryList, events: WishEvents) {
  const ctx = canvas.getContext('2d')
  if (!ctx || motion.matches) return false
  const sprite = makeDustSprite()
  const start = performance.now()
  let particles: Particle[] = []
  let width = 0
  let height = 0
  let sampledAtHandoff = false
  let responded = false
  const embers = Array.from({ length: 58 }, (_, index) => ({
    birth: .11 + index / 58 * 1.24 + range(0, .055),
    slide: range(-26, 38),
    fall: range(-12, 33),
    size: range(.65, 1.65),
    life: range(.52, 1.44),
    light: range(.33, .8),
  }))

  function dust(context: CanvasRenderingContext2D, x: number, y: number, radius: number, light: number) {
    if (light < .017) return
    context.globalAlpha = light
    context.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2)
  }

  function resize(context: CanvasRenderingContext2D) {
    const bounds = canvas.getBoundingClientRect()
    if (width === bounds.width && height === bounds.height) return false
    width = bounds.width
    height = bounds.height
    const ratio = Math.min(devicePixelRatio, 1.6)
    canvas.width = Math.ceil(width * ratio)
    canvas.height = Math.ceil(height * ratio)
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    return true
  }

  function drawLetters(context: CanvasRenderingContext2D, elapsed: number, targetX: number, targetY: number) {
    if (elapsed < .6) {
      for (let index = 8; index < particles.length; index += Math.max(4, Math.floor(particles.length / 19))) {
        const p = particles[index]
        const lift = smooth(elapsed / .6)
        dust(context, p.x + (p.curl * .32) * lift, p.y - p.lift * .11 * lift,
          p.size * 1.85, .68 * Math.sin(lift * Math.PI * .78) * p.light)
      }
      return
    }

    echo.style.opacity = String(1 - smooth((elapsed - .62) / .31))
    const fadeIn = smooth((elapsed - .59) / .19)
    for (const p of particles) {
      const lift = clamp((Math.min(1.8, elapsed) - .64 - p.delay) / .99)
      const sailing = lift * (1.36 - .36 * lift)
      const gathering = smooth((elapsed - 1.8 - p.delay * .16) / (.78 - p.delay * .16))
      const liftX = Math.max(4, Math.min(width - 4, p.x + p.driftX * sailing))
      const liftY = Math.max(7, p.y - p.lift * sailing)
      const bend = Math.sin(Math.PI * gathering)
      const x = liftX + (targetX - liftX) * gathering + p.curl * bend
      const y = liftY + (targetY - liftY) * gathering - (21 + p.lift * .4) * bend
      const opacity = p.light * fadeIn * (1 - .30 * lift) * (1 - gathering ** 5)
      const radius = p.size * (1.75 + .56 * lift)
      dust(context, x, y, radius, opacity)
    }
    context.globalAlpha = 1
    const ignition = smooth((elapsed - 2.04) / .54)
    drawGlow(context, targetX, targetY, ignition, 'gold', .45 + ignition * .55)
  }

  function drawRelease(context: CanvasRenderingContext2D, elapsed: number, fromX: number, fromY: number) {
    const age = elapsed - 2.6
    const toX = width * .965
    const toY = height * .105
    const distance = Math.hypot(toX - fromX, toY - fromY)
    const dx = (toX - fromX) / distance
    const dy = (toY - fromY) / distance
    const flight = (time: number) => .10 * clamp(time / 1.4) + .90 * clamp(time / 1.4) ** 1.78
    const progress = flight(age)
    const afterglow = 1 - smooth((age - 1.4) / .72)
    const head = 1 - smooth((age - 1.23) / .18)
    const x = fromX + dx * distance * progress
    const y = fromY + dy * distance * progress
    const length = Math.min(distance * progress, Math.hypot(width, height) * .26) * (.72 + .28 * afterglow)
    const trailLight = afterglow * (1 - .28 * smooth((age - 1.21) / .22))
    drawStreak(context, { x, y, length, light: trailLight, head }, dx, dy, 'gold')

    for (const ember of embers) {
      const life = (age - ember.birth) / ember.life
      if (life <= 0 || life >= 1) continue
      const position = flight(ember.birth) * distance
      const x = fromX + dx * position + ember.slide * life - dx * life * 20
      const y = fromY + dy * position + ember.fall * life - dy * life * 20
      dust(context, x, y, ember.size * (1.5 - life * .5), ember.light * (1 - life) ** 1.7)
    }
    context.globalAlpha = 1

    const light = smooth(age / .18) * (1 - smooth((age - 1.12) / .65))
    events.reflect(light > .01 ? { x: x - dx * length * .17, y, light } : undefined)
  }

  function tick(timestamp: number) {
    const elapsed = (timestamp - start) / 1000
    const resized = resize(ctx!)
    ctx!.globalAlpha = 1
    ctx!.clearRect(0, 0, width, height)
    if (elapsed >= 6 || motion.matches) {
      events.reflect()
      events.finish()
      return
    }

    if (elapsed < 2.6 && (resized || !sampledAtHandoff && elapsed >= .56)) {
      particles = sampleWish(echo, width <= 600 ? 780 : 1150)
      sampledAtHandoff = elapsed >= .56
    }
    const targetX = width * (width <= 600 ? .43 : .45)
    const targetY = height * (width <= 600 ? .35 : .398)
    if (elapsed < 2.6) drawLetters(ctx!, elapsed, targetX, targetY)
    else drawRelease(ctx!, elapsed, targetX, targetY)
    if (elapsed >= 4 && !responded) {
      responded = true
      events.respond()
    }
    requestAnimationFrame(tick)
  }

  requestAnimationFrame(tick)
  return true
}
