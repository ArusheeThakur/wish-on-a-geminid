import { drawGlow, smooth, drawStreak, makeMeteor, range, sampleMeteor, type Meteor, type MeteorFrame } from './meteor'

// Coordinates of individual stars in the supplied 2720 × 1530 landscape.
const starPositions = [
  [187, 281], [283, 584], [416, 133], [442, 349], [613, 646], [695, 204],
  [768, 441], [899, 79], [1026, 609], [1125, 252], [1276, 422], [1346, 112],
  [1463, 547], [1546, 220], [1565, 389], [1640, 102], [1694, 654], [1751, 298],
  [1873, 487], [1903, 153], [2022, 356], [2107, 575], [2156, 37], [2279, 230],
  [2352, 503], [2464, 105], [2578, 414],
]
const stars = starPositions.map(([x, y], index) => ({
  x,
  y,
  radius: 1.55 + ((index * 13) % 8) * .19,
  period: 2.8 + ((index * 7) % 11) * .39,
  phase: index * 2.399,
  brightness: .22 + ((index * 3) % 7) * .048,
}))

// This scanline sits just below the foreground treeline across the entire source image.
const firstWaterRow = 1246

function sizeCanvas(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, width: number, height: number, ratio: number) {
  canvas.style.height = `${height}px`
  canvas.width = Math.max(1, Math.ceil(width * ratio))
  canvas.height = Math.max(1, Math.ceil(height * ratio))
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
}

function makeStarSprite() {
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 32
  const ctx = sprite.getContext('2d')!
  const glow = ctx.createRadialGradient(16, 16, 0, 16, 16, 16)
  glow.addColorStop(0, '#f0f6ff')
  glow.addColorStop(.21, 'rgba(224, 237, 255, .8)')
  glow.addColorStop(.48, 'rgba(165, 193, 242, .19)')
  glow.addColorStop(1, 'rgba(165, 193, 242, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, 32, 32)
  return sprite
}

export type Reflection = Pick<MeteorFrame, 'x' | 'y' | 'light'> & Partial<Pick<MeteorFrame, 'length' | 'head'>> & { dx?: number; dy?: number }

const ripple = (row: number, depth: number, now: number) => depth ** .74 *
  (Math.sin(row * .14 - now * 1.8) * 1.22 + Math.sin(row * .049 + now * .93) * 2.15)

export function animateScene(
  stage: HTMLElement,
  photo: HTMLImageElement,
  sky: HTMLCanvasElement,
  water: HTMLCanvasElement,
) {
  const waterTexture = document.createElement('canvas')
  const contexts = [sky.getContext('2d'), water.getContext('2d'), waterTexture.getContext('2d', { alpha: false })]
  if (!contexts.every(context => context !== null)) return
  const [skyCtx, waterCtx, textureCtx] = contexts

  const starSprite = makeStarSprite()
  const reflectedSky = document.createElement('canvas')
  const reflectedCtx = reflectedSky.getContext('2d')!
  let ember: { x: number; y: number; born: number } | undefined
  let finalStar: Reflection | undefined

  function settleStar(now: number) {
    if (!ember) { finalStar = undefined; return }
    const progress = motion.matches ? 1 : smooth((now - ember.born) / 1.9)
    const starX = width * .5
    const starY = skyHeight * .67
    const shimmer = motion.matches ? .86 : .76 + .12 * Math.sin(now * 2.1) + .07 * Math.sin(now * 3.7)
    finalStar = {
      x: ember.x + (starX - ember.x) * progress,
      y: ember.y + (starY - ember.y) * progress,
      light: shimmer,
    }
  }
  const lighting = document.createElement('canvas')
  lighting.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;mix-blend-mode:screen;pointer-events:none'
  stage.querySelector('.shade')!.before(lighting)
  const lightCtx = lighting.getContext('2d')!
  let ridge: number[] = []
  let flare: Reflection | undefined
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const rippleMargin = 5
  let width = 0
  let skyHeight = 0
  let openSky = 0
  let waterHeight = 0
  let scale = 1
  let imageX = 0
  let imageY = 0
  let waterRatio = 1
  let hasWaterTexture = false
  let animation = 0
  let previousDraw = -Infinity
  let previousWaterDraw = -Infinity
  let firstMeteor = true
  let nextMeteor = Infinity
  let meteors: Meteor[] = []
  let response: { at: number; region: number }[] = []
  let signatureActive = false
  let silverLight = 1
  let goldenReflection: Reflection | undefined

  function resize() {
    const { width: viewportWidth, height } = stage.getBoundingClientRect()
    if (!viewportWidth || !height) return
    width = viewportWidth

    const photoWidth = photo.naturalWidth || Number(photo.getAttribute('width'))
    const photoHeight = photo.naturalHeight || Number(photo.getAttribute('height'))
    const css = getComputedStyle(stage)
    scale = Math.max(width / photoWidth, height / photoHeight)
    imageX = (width - photoWidth * scale) * parseFloat(css.getPropertyValue('--photo-x')) / 100
    imageY = (height - photoHeight * scale) * parseFloat(css.getPropertyValue('--photo-y')) / 100
    skyHeight = Math.floor(imageY + firstWaterRow * scale)
    // The leftmost mountain peaks are below this line in the master photograph.
    openSky = Math.max(0, imageY + photoHeight * scale * .51)
    waterHeight = height - skyHeight
    reflectedSky.width = Math.ceil(width)
    reflectedSky.height = Math.ceil(skyHeight)
    lighting.width = Math.ceil(width)
    lighting.height = Math.ceil(height)
    water.style.top = `${skyHeight}px`

    waterRatio = Math.min(window.devicePixelRatio, 1.35)
    sizeCanvas(sky, skyCtx, width, skyHeight, Math.min(window.devicePixelRatio, 1.75))
    sizeCanvas(water, waterCtx, width, waterHeight, waterRatio)
    waterTexture.width = Math.ceil((width + rippleMargin * 2) * waterRatio)
    waterTexture.height = water.height
    hasWaterTexture = photo.complete && photo.naturalWidth > 0
    if (hasWaterTexture) {
      if (!ridge.length) {
        // Trace the supplied photograph's skyline in source-relative coordinates.
        const guides = [[0,210],[33,226],[57,218],[82,234],[106,234],[138,219],[153,234],[167,239],[184,255],[201,255],[220,271],[237,267],[258,258],[274,275],[290,286],[306,283],[321,290],[334,288],[349,301],[364,291],[379,284],[397,284],[413,271],[425,269],[434,263],[451,273],[469,274],[487,285],[511,278],[534,274],[559,274],[581,265],[606,255],[633,251],[657,244],[689,236]]
        for (let x = 0; x < 680; x++) {
          const sourceX = x * 689 / 679
          const next = guides.findIndex(point => point[0] >= sourceX)
          const [ax, ay] = guides[Math.max(0, next - 1)]
          const [bx, by] = guides[next]
          ridge.push((ay + (by - ay) * (sourceX - ax) / Math.max(1, bx - ax)) * 383 / 388)
        }
      }
      // Duplicate the edge pixels so horizontal shifts always have valid texture to sample.
      const x = (imageX + rippleMargin) * waterRatio
      const y = (imageY - skyHeight) * waterRatio
      const drawnWidth = photoWidth * scale * waterRatio
      const drawnHeight = photoHeight * scale * waterRatio
      textureCtx.drawImage(photo, x, y, drawnWidth, drawnHeight)
      if (x > 0) textureCtx.drawImage(photo, 0, 0, 1, photoHeight, 0, y, x + 1, drawnHeight)
      const right = x + drawnWidth
      if (right < waterTexture.width) {
        textureCtx.drawImage(photo, photoWidth - 1, 0, 1, photoHeight, right - 1, y, waterTexture.width - right + 1, drawnHeight)
      }
    }
  }

  function drawLighting() {
    lightCtx.clearRect(0, 0, lighting.width, lighting.height)
    if (!flare) return
    const { x, y, light } = flare
    const radius = Math.min(width * .46, 480)
    const glow = lightCtx.createRadialGradient(x, y, 0, x, y, radius)
    glow.addColorStop(0, `rgba(255, 212, 153, ${light * .22})`)
    glow.addColorStop(.28, `rgba(218, 153, 87, ${light * .09})`)
    glow.addColorStop(1, 'rgba(160, 102, 50, 0)')
    lightCtx.fillStyle = glow
    lightCtx.fillRect(0, 0, width, skyHeight)
    const sourceScale = photo.naturalWidth / 680 * scale
    lightCtx.save()
    lightCtx.beginPath()
    ridge.forEach((row, column) => {
      const px = imageX + column * sourceScale
      const py = imageY + row * sourceScale
      if (column === 0) lightCtx.moveTo(px, py)
      else lightCtx.lineTo(px, py)
    })
    const rim = lightCtx.createLinearGradient(x - radius, 0, x + radius, 0)
    rim.addColorStop(0, 'rgba(255, 198, 120, 0)')
    rim.addColorStop(.5, `rgba(255, 211, 156, ${light * .28})`)
    rim.addColorStop(1, 'rgba(255, 198, 120, 0)')
    lightCtx.strokeStyle = rim
    lightCtx.lineWidth = 2.2
    lightCtx.filter = 'blur(2.6px)'
    lightCtx.shadowColor = `rgba(255, 182, 104, ${light * .6})`
    lightCtx.shadowBlur = 8
    lightCtx.stroke()
    lightCtx.restore()
    lightCtx.save()
    lightCtx.translate(x, skyHeight - 8)
    lightCtx.scale(radius * 1.1, 25)
    const mistGlow = lightCtx.createRadialGradient(0, 0, 0, 0, 0, 1)
    mistGlow.addColorStop(0, `rgba(255, 210, 149, ${light * .19})`)
    mistGlow.addColorStop(1, 'rgba(255, 210, 149, 0)')
    lightCtx.fillStyle = mistGlow
    lightCtx.fillRect(-1, -1, 2, 2)
    lightCtx.restore()
  }

  function drawSky(ctx: CanvasRenderingContext2D, now: number, frames: { meteor: Meteor; frame: MeteorFrame }[]) {
    ctx.clearRect(0, 0, width, skyHeight)
    for (const star of stars) {
      const x = imageX + star.x * scale
      const y = imageY + star.y * scale
      if (x < 0 || x > width || y < 0 || y > skyHeight) continue
      const shimmer = (.5 + .5 * Math.sin(now / star.period * 2 * Math.PI + star.phase)) ** 2.5
      const radius = star.radius * Math.max(.68, scale)
      ctx.globalAlpha = star.brightness * shimmer
      ctx.drawImage(starSprite, x - radius, y - radius, radius * 2, radius * 2)
    }
    ctx.globalAlpha = 1
    reflectedCtx.clearRect(0, 0, width, skyHeight)
    for (const { meteor, frame } of frames) {
      drawStreak(ctx, frame, meteor.dx, meteor.dy, meteor.tint, meteor.depth)
      drawStreak(reflectedCtx, frame, meteor.dx, meteor.dy, meteor.tint, meteor.depth * 1.5)
    }
    if (goldenReflection) {
      const gold = goldenReflection
      drawStreak(reflectedCtx, { ...gold, length: gold.length ?? 0, head: gold.head ?? gold.light }, gold.dx ?? 1, gold.dy ?? 0, 'gold')
    }
    if (finalStar) {
      drawGlow(ctx, finalStar.x, finalStar.y, finalStar.light, 'gold', .36)
      drawGlow(reflectedCtx, finalStar.x, finalStar.y, finalStar.light, 'gold', .36)
    }
  }

  function drawWater(ctx: CanvasRenderingContext2D, now: number, frames: { meteor: Meteor; frame: MeteorFrame }[]) {
    if (!hasWaterTexture) return
    ctx.clearRect(0, 0, width, waterHeight)
    const strip = Math.max(3, Math.round(water.height / 58))
    for (let row = 0; row < water.height; row += strip) {
      const depth = row / water.height
      const offset = ripple(row / waterRatio, depth, now)
      const stripHeight = Math.min(strip, water.height - row)
      ctx.drawImage(waterTexture, (rippleMargin - offset) * waterRatio, row, width * waterRatio, stripHeight,
        0, row / waterRatio, width, stripHeight / waterRatio)
    }
    // Small moving highlights follow the bright columns already in the photograph.
    for (let index = 0; index < 4; index++) {
      const depth = .36 + index * .143
      const row = depth * waterHeight
      const center = imageX + [.43, .58, .61, .48][index] * photo.naturalWidth * scale
      const x = center + 4 * ripple(row, depth, now + index)
      const span = 19 + width * .026
      ctx.globalAlpha = .022 + .032 * (.5 + .5 * Math.sin(now * (.69 + index * .17) + index * 2.3))
      ctx.drawImage(starSprite, x - span, row - 1.5, span * 2, 3)
    }
    ctx.globalAlpha = 1
    // Mirror the luminous sky across the shoreline, foreshortened into the lake.
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    ctx.filter = 'blur(1.5px)'
    for (let row = 0; row < waterHeight; row += 2) {
      const depth = row / waterHeight
      const sourceY = (1 - depth) * skyHeight
      const sourceHeight = Math.min(2 / waterHeight * skyHeight, sourceY)
      if (sourceHeight <= 0) continue
      const displacement = ripple(row, depth, now) * (2 + depth * 2.5)
      ctx.globalAlpha = .30 + depth * .28
      ctx.drawImage(reflectedSky, 0, sourceY - sourceHeight, width, sourceHeight,
        displacement, row, width, 2.5)
    }
    ctx.restore()
    // Broaden the gold trail into broken, shimmering bands on the rippled surface.
    const gold = goldenReflection ?? finalStar
    if (gold) {
      const length = gold.length ?? 0
      const samples = length > 0 ? 34 : 7
      ctx.save()
      ctx.globalCompositeOperation = 'screen'
      for (let index = 0; index < samples; index++) {
        const along = index / samples
        const x = gold.x - (gold.dx ?? 0) * length * along
        const sourceY = gold.y - (gold.dy ?? 0) * length * along
        const depth = 1 - sourceY / skyHeight
        if (x < -30 || x > width + 30 || depth < 0 || depth > 1) continue
        const row = depth * waterHeight + (length ? 0 : (index - 3) * 2.8)
        const shimmer = .65 + .35 * Math.sin(now * 3.2 + index * 2.4)
        const span = (length ? 20 : 12) + depth * 16
        const offset = ripple(row, depth, now) * 3
        const band = ctx.createLinearGradient(x - span + offset, 0, x + span + offset, 0)
        band.addColorStop(0, 'rgba(255, 228, 181, 0)')
        band.addColorStop(.5, `rgba(255, 228, 181, ${Math.min(1, gold.light) * (1 - along * .8) * shimmer * .23})`)
        band.addColorStop(1, 'rgba(255, 228, 181, 0)')
        ctx.fillStyle = band
        ctx.fillRect(x - span + offset, row, span * 2, 1.4 + depth)
      }
      ctx.restore()
    }
  }

  function tick(timestamp: number) {
    const now = timestamp / 1000
    settleStar(now)
    if (now >= nextMeteor && width && openSky > 20) {
      meteors.push(makeMeteor(now, width, openSky, firstMeteor))
      firstMeteor = false
      nextMeteor = now + (Math.random() < .12 ? range(.53, .84) : range(1.19, 2.25))
    }

    while (response.length && now >= response[0].at) {
      const { at, region } = response.shift()!
      if (now - at < .4 && openSky > 20) {
        const meteor = makeMeteor(at, width, openSky, false, region)
        if (Math.random() < .24) {
          meteor.brightness = 1.35
          meteor.length *= 1.35
          meteor.depth = 1.65
        }
        if (Math.random() < .48) {
          meteor.depth = range(.35, .62)
          meteor.brightness *= .48
          meteor.length *= .6
          meteor.speed *= .72
        }
        meteors.push(meteor)
      }
    }

    silverLight += ((signatureActive ? .71 : 1) - silverLight) * .13
    const frames = meteors.flatMap(meteor => {
      const frame = sampleMeteor(meteor, now, width)
      if (!frame) return []
      frame.light *= silverLight
      frame.head *= silverLight
      return [{ meteor, frame }]
    })
    meteors = frames.map(({ meteor }) => meteor)
    if (frames.length || now - previousDraw >= .028) {
      drawSky(skyCtx, now, frames)
      previousDraw = now
    }
    if (now - previousWaterDraw >= .028) {
      drawWater(waterCtx, now, frames)
      previousWaterDraw = now
    }
    animation = requestAnimationFrame(tick)
    drawLighting()
  }

  function syncMotion() {
    cancelAnimationFrame(animation)
    meteors = []
    response = []
    if (motion.matches || document.hidden) {
      skyCtx.clearRect(0, 0, width, skyHeight)
      waterCtx.clearRect(0, 0, width, waterHeight)
      lightCtx.clearRect(0, 0, lighting.width, lighting.height)
      settleStar(performance.now() / 1000)
      drawSky(skyCtx, performance.now() / 1000, [])
      drawWater(waterCtx, performance.now() / 1000, [])
      return
    }
    const now = performance.now() / 1000
    nextMeteor = firstMeteor ? Math.max(.66, now + .16) : now + range(.4, 1.2)
    animation = requestAnimationFrame(tick)
  }

  new ResizeObserver(resize).observe(stage)
  photo.addEventListener('load', resize)
  document.addEventListener('visibilitychange', syncMotion)
  motion.addEventListener('change', syncMotion)
  resize()
  syncMotion()

  return {
    leaveStar(origin?: Reflection) {
      ember = { x: origin?.x ?? width * .5, y: origin?.y ?? skyHeight * .67, born: performance.now() / 1000 }
      if (motion.matches) syncMotion()
    },
    clearStar() {
      ember = undefined
      finalStar = undefined
      if (motion.matches) syncMotion()
    },
    illuminate(light?: Reflection) { flare = light },
    skyClearance() { return openSky },
    setGoldReflection(reflection?: Reflection) { goldenReflection = reflection },
    setSignatureActive(active: boolean) { signatureActive = active },
    respond() {
      if (motion.matches || document.hidden) return
      const now = performance.now() / 1000
      response = Array.from({ length: 9 }, (_, group) =>
        Array.from({ length: 3 }, (_, member) => ({
          at: now + group * .43 + member * range(.075, .16) + range(0, .055),
          region: range(.06, .78),
        }))).flat().sort((a, b) => a.at - b.at)
      nextMeteor = now + 4.15
    },
  }
}
