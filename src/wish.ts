import { clamp, drawGlow, drawStreak, range, rightwardFlight, smooth, trailHasExited } from './meteor'
import type { Reflection } from './scene'

interface Point {
  x: number
  y: number
}

interface Particle extends Point {
  driftX: number
  lift: number
  release: number
  sparkle: number
  lag: number
  spread: number
  size: number
  light: number
}

const gatherAt = 1.8
const launchAt = 3.2
const flightTime = 2.0
const longestLag = .64
const goldPadding = 78
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount

function sampleWish(echo: HTMLElement, limit: number) {
  const text = echo.firstChild
  const rect = echo.getBoundingClientRect()
  const bounds = { left: 0, right: rect.width, centerX: rect.left + rect.width / 2, centerY: rect.top + rect.height / 2 }
  if (!(text instanceof Text)) return { bounds, particles: [] }
  const style = getComputedStyle(echo)
  const raster = document.createElement('canvas')
  const ctx = raster.getContext('2d', { willReadFrequently: true })
  if (!ctx || rect.width <= 0 || rect.height <= 0) return { bounds, particles: [] }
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
  let left = Infinity
  let right = -Infinity
  let totalX = 0
  let totalY = 0
  for (let y = 1; y < raster.height; y += 2) {
    for (let x = 1 + (y % 2); x < raster.width; x += 2) {
      const alpha = data[(y * raster.width + x) * 4 + 3]
      if (alpha <= 80) continue
      points.push([x / ratio, y / ratio, alpha / 255])
      left = Math.min(left, x / ratio)
      right = Math.max(right, x / ratio)
      totalX += x / ratio
      totalY += y / ratio
    }
  }
  if (!points.length) return { bounds, particles: [] }
  bounds.left = left
  bounds.right = right
  bounds.centerX = rect.left + totalX / points.length
  bounds.centerY = rect.top + totalY / points.length

  const stride = Math.max(1, points.length / limit)
  const sparkleStep = Math.max(5, Math.floor(Math.min(limit, points.length) / 22))
  const particles: Particle[] = []
  for (let index = 0; index < points.length; index += stride) {
    const [x, y, coverage] = points[Math.floor(index)]
    const column = (x - left) / Math.max(1, right - left)
    const lag = range(.01, longestLag)
    particles.push({
      x: x + rect.left,
      y: y + rect.top,
      driftX: range(16, 92),
      lift: Math.min(range(29, 103), Math.max(4, y + rect.top - 12) * .72),
      release: .65 + column * .98 + range(-.05, .055),
      sparkle: particles.length % sparkleStep === 3 ? range(.25, .43) : Infinity,
      lag,
      spread: range(-1, 1),
      size: range(.82, 1.8),
      light: coverage * range(.67, 1),
    })
  }
  return { bounds, particles }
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

const acceleration = (progress: number) => progress * (.46 + .54 * progress)

function makeWishFlight(width: number, height: number, openSky: number, cloudX: number, cloudY: number) {
  const launchY = Math.min(height * .40, openSky * .86)
  const launchX = width * (width <= 600 ? .37 : .32)
  const route = rightwardFlight(width, launchX, launchY, Math.min(36, launchY * .53), 0, goldPadding)
  const trail = Math.min(Math.hypot(width, height) * .39, width * .58)
  const distance = Math.max(route.exitDistance + trail + 2,
    (route.exitDistance + 6) / acceleration(1 - longestLag / flightTime))

  const gatherDuration = launchAt - gatherAt
  // The curve arrives with the same velocity vector as the accelerating flight.
  const approach = (distance * .46 / flightTime) * gatherDuration / 3
  const endControlX = route.x - route.dx * approach
  const endControlY = route.y - route.dy * approach
  const originX = Math.max(4, Math.min(cloudX + 36, endControlX - 21))
  const originY = Math.min(height - 9, Math.max(cloudY - 45, endControlY + 38))
  const startControlX = mix(originX, endControlX, .39)
  const startControlY = mix(originY, endControlY, .60)

  return {
    ...route,
    trail,
    at(elapsed: number, point: Point) {
      if (elapsed >= launchAt) {
        const traveled = distance * acceleration((elapsed - launchAt) / flightTime)
        point.x = route.x + route.dx * traveled
        point.y = route.y + route.dy * traveled
        return traveled
      }

      const progress = clamp((elapsed - gatherAt) / gatherDuration)
      const remaining = 1 - progress
      const a = remaining ** 3
      const b = 3 * remaining ** 2 * progress
      const c = 3 * remaining * progress ** 2
      const d = progress ** 3
      point.x = a * originX + b * startControlX + c * endControlX + d * route.x
      point.y = a * originY + b * startControlY + c * endControlY + d * route.y
      return 0
    },
  }
}

interface WishEvents {
  skyClearance: () => number
  illuminate: (light?: Reflection) => void
  reflect: (reflection?: Reflection) => void
  respond: (origin: Reflection) => void
  finish: () => void
}

export function playWish(canvas: HTMLCanvasElement, echo: HTMLElement, motion: MediaQueryList, events: WishEvents) {
  const context = canvas.getContext('2d')
  if (!context || motion.matches) return false
  const ctx = context
  const sprite = makeDustSprite()
  const start = performance.now()
  let width = 0
  let height = 0
  let sampledAtHandoff = false
  let responded = false
  let exited = false
  let sourceRect = echo.getBoundingClientRect()
  let wish = sampleWish(echo, canvas.clientWidth <= 600 ? 1300 : 2100)
  let flight: ReturnType<typeof makeWishFlight>
  const head = { x: 0, y: 0 }
  const pathPoint = { x: 0, y: 0 }

  function resize() {
    const bounds = canvas.getBoundingClientRect()
    if (width === bounds.width && height === bounds.height) return false
    width = bounds.width
    height = bounds.height
    const ratio = Math.min(devicePixelRatio, 1.6)
    canvas.width = Math.ceil(width * ratio)
    canvas.height = Math.ceil(height * ratio)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    return true
  }

  function revealParticles(elapsed: number) {
    const front = mix(wish.bounds.left - 13, wish.bounds.right + 13, clamp((elapsed - .60) / 1.12))
    echo.style.maskImage = `linear-gradient(to right, transparent ${front - 10}px, black ${front + 10}px)`
  }

  function drawDust(elapsed: number) {
    let leftmost = Infinity
    const lagGrowth = smooth((elapsed - 2.06) / 1.08)
    for (const p of wish.particles) {
      const age = Math.max(0, elapsed - Math.min(p.release, p.sparkle))
      const lift = age - .21 * (1 - Math.exp(-age / .21))
      const opening = smooth((elapsed - p.release + .025) / .18)
      const glint = .44 * smooth((elapsed - p.sparkle) / .25) * (1 - opening)
      const strength = p.light * (opening + glint)
      if (strength < .015) continue

      const gatherStart = gatherAt + p.lag * .22
      const gatherEnd = 3.02 + p.lag * .62
      const gather = smooth((elapsed - gatherStart) / (gatherEnd - gatherStart))
      let x = p.x + p.driftX * lift + 13 * p.spread * Math.sin(lift * 3.1)
      let y = p.y - p.lift * lift + 11 * p.spread * Math.sin(lift * 2.5)
      if (gather > 0) {
        flight.at(elapsed - p.lag * lagGrowth, pathPoint)
        const wakeWidth = p.spread * (2.8 + p.lag * 30) * (.72 + .28 * Math.sin(elapsed * 4 + p.size))
        const arc = p.spread * Math.sin(Math.PI * gather) * 34
        x = mix(x, pathPoint.x - flight.dy * wakeWidth, gather) + arc
        y = mix(y, pathPoint.y + flight.dx * wakeWidth, gather) - Math.abs(arc * .6)
      }
      const opacity = strength * mix(.98, .68 - p.lag * .28, gather)
      const radius = p.size * mix(2.05 + .42 * opening, 1.52 + p.lag * .30, gather)
      leftmost = Math.min(leftmost, x - radius)
      ctx.globalAlpha = opacity
      ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2)
    }
    ctx.globalAlpha = 1
    return leftmost
  }

  function renderWish(elapsed: number) {
    const traveled = flight.at(elapsed, head)
    const age = elapsed - launchAt
    const length = Math.min(traveled, flight.trail * (.37 + .63 * smooth(age / .76)))
    const strength = smooth((elapsed - 2.40) / .72)
    // A single broad pulse grows out of the gathering particles.
    const flare = smooth((elapsed - 2.64) / .49) * (1 - smooth((elapsed - 3.16) / .65))
    const travelingLight = .42 * smooth(age / .22) * smooth((width + 100 - head.x) / 220)
    events.illuminate(flare + travelingLight > .001 ? { ...head, light: Math.min(1, flare + travelingLight) } : undefined)
    if (flare > 0) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      drawGlow(ctx, head.x, head.y, flare * .65, 'gold', 1.8)
      ctx.restore()
    }
    if (age >= 0) {
      drawStreak(ctx, { ...head, length, light: strength, head: strength }, flight.dx, flight.dy, 'gold')
    } else {
      drawGlow(ctx, head.x, head.y, strength, 'gold', .53 + strength * .47)
    }
    const leftmostDust = drawDust(elapsed)

    const reflectedTailX = head.x - flight.dx * length
    const reflection = (smooth((elapsed - 2.65) / .49) + flare * .65) * smooth((width + 51 - reflectedTailX) / 134)
    events.reflect(reflection > .01 ? { ...head, length, dx: flight.dx, dy: flight.dy, light: reflection } : undefined)

    if (!responded && age > 0 && head.x >= width - Math.min(180, width * .23)) {
      responded = true
      events.respond({ x: Math.min(width * .83, head.x - flight.dx * length * .5), y: head.y - flight.dy * length * .5, light: .8 })
    }
    if (age >= 0 && leftmostDust >= width && trailHasExited(head.x, length, flight.dx, width, goldPadding)) {
      exited = true
    }
  }

  function tick(timestamp: number) {
    const elapsed = (timestamp - start) / 1000
    const resized = resize()
    ctx.clearRect(0, 0, width, height)
    if (motion.matches || elapsed >= 6.8 && exited) {
      echo.style.removeProperty('mask-image')
      echo.style.removeProperty('opacity')
      events.reflect()
      events.illuminate()
      events.finish()
      return
    }

    const handoff = !sampledAtHandoff && elapsed >= .55
    if (resized || handoff) {
      const rect = echo.getBoundingClientRect()
      if (elapsed < gatherAt && (rect.x !== sourceRect.x || rect.y !== sourceRect.y || rect.width !== sourceRect.width)) {
        wish = sampleWish(echo, width <= 600 ? 1300 : 2100)
        sourceRect = rect
      }
      flight = makeWishFlight(width, height, events.skyClearance() || height * .5, wish.bounds.centerX, wish.bounds.centerY)
      sampledAtHandoff ||= handoff
    }
    if (elapsed >= .60 && elapsed < 1.72) revealParticles(elapsed)
    if (elapsed >= 1.72 && !echo.style.opacity) echo.style.opacity = '0'
    if (!exited) renderWish(elapsed)
    requestAnimationFrame(tick)
  }

  requestAnimationFrame(tick)
  return true
}
