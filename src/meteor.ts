const range = (min: number, max: number) => min + Math.random() * (max - min)
const clamp = (value: number) => Math.max(0, Math.min(1, value))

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

export function makeMeteor(now: number, width: number, skyHeight: number, first: boolean): Meteor {
  const startX = width * (first ? .86 : range(.22, .98))
  const startY = skyHeight * (first ? .16 : range(.12, .39))
  const radiantX = width * .98
  const radiantY = -skyHeight * .01
  const angle = Math.atan2(startY - radiantY, startX - radiantX) + (first ? .24 : range(-.09, .19))
  const dx = Math.cos(angle)
  const dy = Math.sin(angle)
  const reach = Math.hypot(width, skyHeight)
  const travel = Math.min(reach * (first ? .27 : range(.14, .30)), (skyHeight * .90 - startY) / Math.max(.01, dy))
  const brightness = first ? .93 : range(.37, .94)

  return {
    born: now,
    startX,
    startY,
    dx,
    dy,
    duration: first ? .86 : range(.64, 1.08),
    travel,
    length: reach * (first ? .185 : range(.10, .21)),
    brightness,
    reflects: first || brightness > .75,
  }
}

export function sampleMeteor(meteor: Meteor, now: number): MeteorFrame | undefined {
  const age = now - meteor.born
  const progress = clamp(age / meteor.duration)
  const afterglow = clamp((age - meteor.duration) / .56)
  if (afterglow === 1) return

  const distance = meteor.travel * (.26 * progress + .74 * progress ** 1.44)
  const ignition = clamp(age / .16)
  const light = meteor.brightness * ignition * (1 - afterglow) ** 2.3
  const head = light * (1 - clamp((progress - .84) / .16))
  return {
    x: meteor.startX + distance * meteor.dx,
    y: meteor.startY + distance * meteor.dy,
    length: Math.min(distance, meteor.length) * (1 - .18 * afterglow),
    light,
    head,
  }
}

export function drawMeteor(ctx: CanvasRenderingContext2D, meteor: Meteor, frame: MeteorFrame) {
  const { x, y, length, light, head } = frame
  if (length < 1 || light < .007) return
  const tailX = x - meteor.dx * length
  const tailY = y - meteor.dy * length
  const normalX = -meteor.dy
  const normalY = meteor.dx

  function trail(thickness: number, color: string, opacity: number) {
    const gradient = ctx.createLinearGradient(tailX, tailY, x, y)
    gradient.addColorStop(0, `rgba(${color}, 0)`)
    gradient.addColorStop(.46, `rgba(${color}, ${opacity * .23})`)
    gradient.addColorStop(.85, `rgba(${color}, ${opacity * .68})`)
    gradient.addColorStop(1, `rgba(${color}, ${opacity})`)
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.moveTo(tailX, tailY)
    ctx.lineTo(x + normalX * thickness, y + normalY * thickness)
    ctx.lineTo(x + meteor.dx * thickness * .4, y + meteor.dy * thickness * .4)
    ctx.lineTo(x - normalX * thickness, y - normalY * thickness)
    ctx.closePath()
    ctx.fill()
  }

  trail(5.5, '146, 179, 230', light * .13)
  trail(2.6, '188, 213, 248', light * .30)
  trail(.87, '240, 246, 255', light * .96)

  if (head < .01) return
  const radius = 11
  const glow = ctx.createRadialGradient(x, y, 0, x, y, radius)
  glow.addColorStop(0, `rgba(249, 252, 255, ${head})`)
  glow.addColorStop(.14, `rgba(223, 235, 255, ${head * .72})`)
  glow.addColorStop(.42, `rgba(160, 197, 249, ${head * .19})`)
  glow.addColorStop(1, 'rgba(121, 159, 218, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
}
