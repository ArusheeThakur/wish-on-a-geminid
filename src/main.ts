import '@fontsource/cormorant-garamond/latin-500.css'
import '@fontsource/cormorant-garamond/latin-500-italic.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import './style.css'
import { animateScene } from './scene'

const scene = document.querySelector<HTMLElement>('.scene')!
const landscape = document.querySelector<HTMLImageElement>('.landscape')!
const sky = document.querySelector<HTMLCanvasElement>('.sky')!
const water = document.querySelector<HTMLCanvasElement>('.water')!

animateScene(scene, landscape, sky, water)

const form = document.querySelector<HTMLFormElement>('.wish-form')!
const input = document.querySelector<HTMLInputElement>('#wish')!
const status = document.querySelector<HTMLElement>('.wish-form__status')!

input.addEventListener('input', () => {
  input.setCustomValidity('')
  status.textContent = ''
})

form.addEventListener('submit', (event) => {
  event.preventDefault()
  if (!input.value.trim()) {
    input.setCustomValidity('Enter a wish first.')
    input.reportValidity()
    return
  }
  status.textContent = 'Your wish is ready.'
})
