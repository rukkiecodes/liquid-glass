import './style.css'
import { LiquidGlass, supportsSvgBackdropFilter } from './liquid-glass'
import { resolveOptions } from '../core'
import type { GlassOptions } from '../core'

// ---------------------------------------------------------------- presets
type Preset = { label: string; opts: Partial<GlassOptions> }

const PRESETS: Preset[] = [
  { label: 'iOS 26', opts: { bezelWidth: 18, depth: 14, ior: 1.45, blur: 2, saturation: 1.6, profile: 'lens', specular: { intensity: 0.65, shininess: 28, lightDir: [-0.45, -0.7, 0.55] } } },
  { label: 'Water', opts: { bezelWidth: 26, depth: 20, ior: 1.33, blur: 1, saturation: 1.4, profile: 'lens', specular: { intensity: 0.5, shininess: 18, lightDir: [-0.45, -0.7, 0.55] } } },
  { label: 'Thick', opts: { bezelWidth: 34, depth: 32, ior: 1.5, blur: 3, saturation: 1.7, profile: 'lens', specular: { intensity: 0.72, shininess: 30, lightDir: [-0.45, -0.7, 0.55] } } },
  { label: 'Subtle', opts: { bezelWidth: 12, depth: 7, ior: 1.4, blur: 2, saturation: 1.3, profile: 'smooth', specular: { intensity: 0.4, shininess: 22, lightDir: [-0.45, -0.7, 0.55] } } },
  { label: 'Frost', opts: { bezelWidth: 16, depth: 8, ior: 1.45, blur: 10, saturation: 1.9, profile: 'lens', specular: { intensity: 0.55, shininess: 26, lightDir: [-0.45, -0.7, 0.55] } } },
]

const TINTS = [
  { label: 'Clear', value: 'rgba(255,255,255,0.10)' },
  { label: 'Milk', value: 'rgba(255,255,255,0.22)' },
  { label: 'Warm', value: 'rgba(255,214,170,0.16)' },
  { label: 'Cool', value: 'rgba(150,190,255,0.16)' },
  { label: 'None', value: 'rgba(255,255,255,0.02)' },
]

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!

// ---------------------------------------------------------------- static glass
document.querySelectorAll<HTMLElement>('[data-glass="hero"], [data-glass="step"]').forEach(el => {
  new LiquidGlass(el, { bezelWidth: 22, depth: 16, ior: 1.46, blur: 3, saturation: 1.5 })
})

// ---------------------------------------------------------------- draggable helper
function makeDraggable(el: HTMLElement, bounds: HTMLElement) {
  el.style.position = 'absolute'
  const centre = () => {
    const b = bounds.getBoundingClientRect()
    el.style.left = `${Math.round((b.width - el.offsetWidth) / 2)}px`
    el.style.top = `${Math.round((b.height - el.offsetHeight) / 2)}px`
  }
  requestAnimationFrame(centre)

  let dragging = false
  let ox = 0
  let oy = 0
  el.addEventListener('pointerdown', e => {
    dragging = true
    el.setPointerCapture(e.pointerId)
    ox = e.clientX - el.offsetLeft
    oy = e.clientY - el.offsetTop
  })
  el.addEventListener('pointermove', e => {
    if (!dragging) return
    const b = bounds.getBoundingClientRect()
    const nx = Math.max(0, Math.min(e.clientX - ox, b.width - el.offsetWidth))
    const ny = Math.max(0, Math.min(e.clientY - oy, b.height - el.offsetHeight))
    el.style.left = `${nx}px`
    el.style.top = `${ny}px`
  })
  const stop = () => (dragging = false)
  el.addEventListener('pointerup', stop)
  el.addEventListener('pointercancel', stop)
}

// ---------------------------------------------------------------- playground
const pgEl = $('#pgGlass')
let state: GlassOptions = resolveOptions(PRESETS[0].opts)

// live displacement-map preview
const mapCanvas = $<HTMLCanvasElement>('#pgMap')
const mapCtx = mapCanvas.getContext('2d')!
const mapSrc = document.createElement('canvas')
const mapSrcCtx = mapSrc.getContext('2d')!

const pgGlass = new LiquidGlass(pgEl, state, {
  onRender(field) {
    mapSrc.width = field.width
    mapSrc.height = field.height
    mapSrcCtx.putImageData(new ImageData(field.displacement as unknown as Uint8ClampedArray, field.width, field.height), 0, 0)
    mapCanvas.height = Math.round((mapCanvas.width * field.height) / field.width)
    mapCtx.imageSmoothingEnabled = false
    mapCtx.clearRect(0, 0, mapCanvas.width, mapCanvas.height)
    mapCtx.drawImage(mapSrc, 0, 0, mapCanvas.width, mapCanvas.height)
  },
})
makeDraggable(pgEl, $('.pg-stage'))

function apply() {
  pgGlass.setOptions(state)
  syncUI()
}

// bind a range input to a numeric field, with a formatter
function bindRange(id: string, valId: string, get: () => number, set: (v: number) => void, fmt = (v: number) => String(v)) {
  const input = $<HTMLInputElement>(id)
  const label = $(valId)
  const update = () => {
    label.textContent = fmt(get())
    input.value = String(get())
  }
  input.addEventListener('input', () => {
    set(parseFloat(input.value))
    label.textContent = fmt(get())
    pgGlass.setOptions(state)
  })
  ;(bindRange as unknown as { _syncers: (() => void)[] })._syncers ||= []
  ;(bindRange as unknown as { _syncers: (() => void)[] })._syncers.push(update)
}
function syncUI() {
  ;((bindRange as unknown as { _syncers: (() => void)[] })._syncers || []).forEach(f => f())
}

bindRange('#c-bezel', '#v-bezel', () => state.bezelWidth, v => (state.bezelWidth = v), v => `${v}px`)
bindRange('#c-depth', '#v-depth', () => state.depth, v => (state.depth = v), v => `${v}px`)
bindRange('#c-ior', '#v-ior', () => state.ior, v => (state.ior = v), v => v.toFixed(2))
bindRange('#c-blur', '#v-blur', () => state.blur, v => (state.blur = v), v => `${v}px`)
bindRange('#c-sat', '#v-sat', () => state.saturation, v => (state.saturation = v), v => `${v.toFixed(2)}×`)
bindRange('#c-spec', '#v-spec', () => state.specular.intensity, v => (state.specular = { ...state.specular, intensity: v }), v => v.toFixed(2))
bindRange('#c-shine', '#v-shine', () => state.specular.shininess, v => (state.specular = { ...state.specular, shininess: v }), v => String(v))

// profile segmented control
$('#c-profile').querySelectorAll<HTMLButtonElement>('button').forEach(btn => {
  btn.addEventListener('click', () => {
    $('#c-profile').querySelectorAll('button').forEach(b => b.classList.remove('is-active'))
    btn.classList.add('is-active')
    state.profile = btn.dataset.profile as 'lens' | 'smooth'
    pgGlass.setOptions(state)
  })
})

// tint swatches
const tintWrap = $('#c-tint')
TINTS.forEach((t, i) => {
  const b = document.createElement('button')
  b.style.background = t.value
  b.title = t.label
  if (i === 0) b.classList.add('is-active')
  b.addEventListener('click', () => {
    tintWrap.querySelectorAll('button').forEach(x => x.classList.remove('is-active'))
    b.classList.add('is-active')
    state.tint = t.value
    pgGlass.setOptions(state)
  })
  tintWrap.appendChild(b)
})

// presets
const presetWrap = $('#pgPresets')
PRESETS.forEach((p, i) => {
  const b = document.createElement('button')
  b.textContent = p.label
  if (i === 0) b.classList.add('is-active')
  b.addEventListener('click', () => {
    presetWrap.querySelectorAll('button').forEach(x => x.classList.remove('is-active'))
    b.classList.add('is-active')
    state = resolveOptions(p.opts)
    // sync the profile control
    $('#c-profile').querySelectorAll('button').forEach(x =>
      x.classList.toggle('is-active', x.getAttribute('data-profile') === state.profile)
    )
    apply()
  })
  presetWrap.appendChild(b)
})

syncUI()

// ---------------------------------------------------------------- drag lens
new LiquidGlass($('#dragLens'), { bezelWidth: 30, depth: 22, ior: 1.5, blur: 1, saturation: 1.5, specular: { intensity: 0.7, shininess: 26, lightDir: [-0.45, -0.7, 0.55] } })
makeDraggable($('#dragLens'), $('#lensStage'))

// ---------------------------------------------------------------- backends
document.querySelectorAll<HTMLElement>('[data-glass="step"]').forEach(() => {})

// ---------------------------------------------------------------- fallback note
if (!supportsSvgBackdropFilter()) {
  const note = document.querySelector<HTMLElement>('[data-fallback-note]')
  if (note) note.hidden = false
}
