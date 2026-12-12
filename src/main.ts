import '@fontsource/cormorant-garamond/latin-500.css'
import '@fontsource/cormorant-garamond/latin-500-italic.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import './style.css'
import { animateScene } from './scene'
import { playWish } from './wish'

const scene = animateScene(
  document.querySelector<HTMLElement>('.scene')!,
  document.querySelector<HTMLImageElement>('.landscape')!,
  document.querySelector<HTMLCanvasElement>('.sky')!,
  document.querySelector<HTMLCanvasElement>('.water')!,
)

const experience = document.querySelector<HTMLElement>('.experience')!
const writing = document.querySelector<HTMLElement>('.wish')!
const form = document.querySelector<HTMLFormElement>('.wish-form')!
const input = document.querySelector<HTMLTextAreaElement>('#wish')!
const echo = document.querySelector<HTMLElement>('.wish-echo')!
const field = document.querySelector<HTMLElement>('.wish-field')!
const canvas = document.querySelector<HTMLCanvasElement>('.wish-sky')!
const confirmation = document.querySelector<HTMLElement>('.confirmation')!
const heading = document.querySelector<HTMLElement>('#confirmation-title')!
const again = document.querySelector<HTMLButtonElement>('.again')!
const motion = window.matchMedia('(prefers-reduced-motion: reduce)')

function fitWish() {
  field.style.removeProperty('--wish-font-size')
  const height = Math.max(68, Math.min(250, window.innerHeight * .29))
  if (echo.offsetHeight <= height) return

  const regularSize = parseFloat(getComputedStyle(field).fontSize)
  const fittingSize = regularSize * Math.sqrt(height / echo.offsetHeight) * .92
  field.style.setProperty('--wish-font-size', `${Math.max(20, fittingSize)}px`)
}

function updateEcho() {
  const line = input.value.replace(/[\r\n]/g, ' ')
  if (line !== input.value) {
    const caret = input.selectionStart
    input.value = line
    input.setSelectionRange(caret, caret)
  }
  echo.textContent = input.value || '\u00a0'
  input.setCustomValidity('')
  fitWish()
}

function confirmWish() {
  scene?.setSignatureActive(false)
  if (motion.matches) scene?.leaveStar()
  form.reset()
  updateEcho()
  echo.style.removeProperty('opacity')
  confirmation.hidden = false
  experience.dataset.phase = 'confirmed'
  heading.focus({ preventScroll: true })
}

input.addEventListener('input', updateEcho)
input.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.isComposing) return
  event.preventDefault()
  if (!event.repeat) form.requestSubmit()
})
window.addEventListener('pageshow', updateEcho)
window.addEventListener('resize', fitWish)
void document.fonts.ready.then(fitWish)

form.addEventListener('submit', (event) => {
  event.preventDefault()
  if (experience.dataset.phase !== 'writing') return
  if (!input.value.trim()) {
    input.setCustomValidity('Enter a wish first.')
    input.reportValidity()
    return
  }

  updateEcho()
  experience.dataset.phase = 'sending'
  input.blur()
  writing.inert = true
  scene?.setSignatureActive(true)
  const playing = playWish(canvas, echo, motion, {
    skyClearance: () => scene?.skyClearance() ?? 0,
    illuminate: (light) => scene?.illuminate(light),
    reflect: (reflection) => scene?.setGoldReflection(reflection),
    respond: (origin) => {
      scene?.leaveStar(origin)
      scene?.setSignatureActive(false)
      scene?.respond()
    },
    finish: confirmWish,
  })
  if (!playing) window.setTimeout(confirmWish, 480)
})

again.addEventListener('click', async () => {
  if (experience.dataset.phase !== 'confirmed') return
  const opacity = getComputedStyle(confirmation).opacity
  scene?.clearStar()
  experience.dataset.phase = 'returning'
  const fade = confirmation.animate([{ opacity }, { opacity: 0 }], { duration: 280, fill: 'forwards', easing: 'ease' })
  await fade.finished
  confirmation.hidden = true
  fade.cancel()
  writing.inert = false
  experience.dataset.phase = 'writing'
  input.focus({ preventScroll: true })
})
