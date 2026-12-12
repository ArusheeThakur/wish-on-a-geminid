import { drawMeteor, makeMeteor, sampleMeteor, type Meteor, type MeteorFrame } from './meteor'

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
  brightness: .15 + ((index * 3) % 7) * .039,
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

function drawReflection(ctx: CanvasRenderingContext2D, frame: MeteorFrame, now: number, skyHeight: number, waterHeight: number) {
  const depth = .1 + .79 * (1 - frame.y / skyHeight)
  const y = waterHeight * depth
  const width = 9 + depth * 37
  const x = frame.x + Math.sin(now * 3 + depth * 9) * 2

  for (let index = 0; index < 5; index++) {
    const rowX = x + Math.sin(index * 2.7 + now * 4) * width * .21
    const rowY = y + (index - 2) * (1.3 + depth)
    const half = width * (.32 + .16 * Math.cos(index * 2.9))
    const gradient = ctx.createLinearGradient(rowX - half, rowY, rowX + half, rowY)
    gradient.addColorStop(0, 'rgba(189, 215, 255, 0)')
    gradient.addColorStop(.5, `rgba(189, 215, 255, ${frame.light * (.11 - .015 * Math.abs(index - 2))})`)
    gradient.addColorStop(1, 'rgba(189, 215, 255, 0)')
    ctx.fillStyle = gradient
    ctx.fillRect(rowX - half, rowY, half * 2, .9 + depth * .35)
  }
}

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
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const rippleMargin = 3
  let width = 0
  let skyHeight = 0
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
  let meteor: Meteor | undefined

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
    waterHeight = height - skyHeight
    water.style.top = `${skyHeight}px`

    waterRatio = Math.min(window.devicePixelRatio, 1.35)
    sizeCanvas(sky, skyCtx, width, skyHeight, Math.min(window.devicePixelRatio, 1.75))
    sizeCanvas(water, waterCtx, width, waterHeight, waterRatio)
    waterTexture.width = Math.ceil((width + rippleMargin * 2) * waterRatio)
    waterTexture.height = water.height
    hasWaterTexture = photo.complete && photo.naturalWidth > 0
    if (hasWaterTexture) {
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

  function drawSky(ctx: CanvasRenderingContext2D, now: number, frame?: MeteorFrame) {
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
    if (meteor && frame) drawMeteor(ctx, meteor, frame)
  }

  function drawWater(ctx: CanvasRenderingContext2D, now: number, frame?: MeteorFrame) {
    if (!hasWaterTexture) return
    ctx.clearRect(0, 0, width, waterHeight)
    const strip = Math.max(3, Math.round(water.height / 58))
    for (let row = 0; row < water.height; row += strip) {
      const depth = row / water.height
      const offset = depth ** .8 * (Math.sin(row * .135 - now * 1.52) * .65 + Math.sin(row * .048 + now * .78) * 1.12)
      const stripHeight = Math.min(strip, water.height - row)
      ctx.drawImage(waterTexture, (rippleMargin - offset) * waterRatio, row, width * waterRatio, stripHeight,
        0, row / waterRatio, width, stripHeight / waterRatio)
    }
    if (meteor?.reflects && frame && frame.light > .01) {
      drawReflection(ctx, frame, now, skyHeight, waterHeight)
    }
  }

  function tick(timestamp: number) {
    const now = timestamp / 1000
    if (now >= nextMeteor && !meteor && width && skyHeight) {
      meteor = makeMeteor(now, width, skyHeight, firstMeteor)
      firstMeteor = false
      nextMeteor = now + 6 + Math.random() * 7
    }

    const frame = meteor && sampleMeteor(meteor, now)
    if (!frame) meteor = undefined
    if (frame || now - previousDraw > 1 / 30) {
      drawSky(skyCtx, now, frame)
      previousDraw = now
    }
    if (now - previousWaterDraw > 1 / 30) {
      drawWater(waterCtx, now, frame)
      previousWaterDraw = now
    }
    animation = requestAnimationFrame(tick)
  }

  function syncMotion() {
    cancelAnimationFrame(animation)
    meteor = undefined
    if (motion.matches || document.hidden) {
      skyCtx.clearRect(0, 0, width, skyHeight)
      waterCtx.clearRect(0, 0, width, waterHeight)
      return
    }
    const now = performance.now() / 1000
    nextMeteor = firstMeteor ? Math.max(.72, now + .22) : now + 2 + Math.random() * 4
    animation = requestAnimationFrame(tick)
  }

  new ResizeObserver(resize).observe(stage)
  photo.addEventListener('load', resize)
  document.addEventListener('visibilitychange', syncMotion)
  motion.addEventListener('change', syncMotion)
  resize()
  syncMotion()
}
