/**
 * Web adapter — framework-agnostic.
 *
 * Pipeline per element:
 *   ResizeObserver → rasterizeGlassField() → canvas → data URL
 *     → <feImage> + <feGaussianBlur> + <feDisplacementMap> + <feColorMatrix>
 *     → backdrop-filter: url(#lg-N)
 *
 * Browser reality check: only Chromium currently applies SVG filters inside
 * `backdrop-filter`, so it gets the real refraction. Safari/Firefox fall back
 * to blur + saturate (the classic frosted look) while still painting the rim
 * highlight, which fakes the lensing convincingly.
 */

import { rasterizeGlassField, resolveOptions } from '../core'
import type { GlassFieldMaps, GlassOptions } from '../core'

let uid = 0
let svgRoot: SVGSVGElement | null = null

/** One hidden <svg><defs> shared by every glass instance on the page. */
function ensureSvgRoot(): SVGSVGElement {
  if (svgRoot && document.contains(svgRoot)) return svgRoot
  const NS = 'http://www.w3.org/2000/svg'
  svgRoot = document.createElementNS(NS, 'svg')
  svgRoot.setAttribute('width', '0')
  svgRoot.setAttribute('height', '0')
  svgRoot.style.cssText = 'position:fixed;left:-9999px;top:-9999px'
  svgRoot.appendChild(document.createElementNS(NS, 'defs'))
  document.body.appendChild(svgRoot)
  return svgRoot
}

/**
 * Chromium is the only engine that applies `url()` filters inside
 * `backdrop-filter`. Safari/Firefox report `CSS.supports()` true but don't
 * actually apply them, so we gate on being a Chromium engine as well. We do
 * NOT sniff the UA string: "CriOS" (Chrome on iOS) is WebKit and must read as
 * unsupported.
 */
export function supportsSvgBackdropFilter(): boolean {
  if (typeof window === 'undefined' || typeof CSS === 'undefined') return false
  const uaData = (navigator as { userAgentData?: { brands?: { brand: string }[] } }).userAgentData
  const isChromium = uaData?.brands
    ? uaData.brands.some(b => /Chromium/i.test(b.brand))
    : 'chrome' in window
  return isChromium && CSS.supports('backdrop-filter', 'url(#x)')
}

function mapsToDataUrl(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  canvas: HTMLCanvasElement
): string {
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.putImageData(new ImageData(data as unknown as Uint8ClampedArray, width, height), 0, 0)
  return canvas.toDataURL()
}

export interface LiquidGlassEvents {
  /** Fired after each render with the fresh field + whether real refraction is on. */
  onRender?: (field: GlassFieldMaps, refracting: boolean) => void
}

/**
 * Attach liquid glass to an element. The element should have a `border-radius`
 * and something behind it to refract. Content placed inside stays crisp on top.
 */
export class LiquidGlass {
  readonly el: HTMLElement
  readonly id = `lg-${++uid}`
  refracting = false
  field: GlassFieldMaps | null = null

  private opts: Partial<GlassOptions>
  private events: LiquidGlassEvents
  private filterEl: SVGFilterElement | null = null
  private readonly highlightEl: HTMLDivElement
  private readonly dispCanvas = document.createElement('canvas')
  private readonly glowCanvas = document.createElement('canvas')
  private readonly ro: ResizeObserver
  private raf = 0

  constructor(el: HTMLElement, opts: Partial<GlassOptions> = {}, events: LiquidGlassEvents = {}) {
    this.el = el
    this.opts = opts
    this.events = events

    el.style.position ||= 'relative'
    el.style.isolation = 'isolate'
    el.style.overflow ||= 'hidden'

    // Rim-highlight overlay. Absolute + screen-blended over the refraction; the
    // demo's own content is added after and paints on top.
    this.highlightEl = document.createElement('div')
    Object.assign(this.highlightEl.style, {
      position: 'absolute',
      inset: '0',
      borderRadius: 'inherit',
      pointerEvents: 'none',
      backgroundSize: '100% 100%',
      mixBlendMode: 'screen',
      zIndex: '0',
    } as CSSStyleDeclaration)
    el.prepend(this.highlightEl)

    this.ro = new ResizeObserver(() => this.schedule())
    this.ro.observe(el)
    this.schedule()
  }

  setOptions(partial: Partial<GlassOptions>): void {
    this.opts = { ...this.opts, ...partial }
    this.schedule()
  }

  getOptions(): GlassOptions {
    return resolveOptions(this.opts)
  }

  /** Force a synchronous re-render (e.g. after moving the element). */
  render(): void {
    const rect = this.el.getBoundingClientRect()
    if (rect.width < 4 || rect.height < 4) return

    const opts = resolveOptions(this.opts)
    const radius = parseFloat(getComputedStyle(this.el).borderRadius) || 0
    const maps = rasterizeGlassField({ width: rect.width, height: rect.height, radius }, opts, {
      scale: Math.min(window.devicePixelRatio || 1, 2),
    })
    this.field = maps

    // Tint + rim highlight always paint (they carry the look on every browser).
    this.el.style.backgroundColor = opts.tint
    this.highlightEl.style.backgroundImage = `url(${mapsToDataUrl(
      maps.highlight,
      maps.width,
      maps.height,
      this.glowCanvas
    )})`

    const fallback = `blur(${Math.max(opts.blur, 6)}px) saturate(${opts.saturation})`
    if (supportsSvgBackdropFilter()) {
      this.buildFilter(maps, opts)
      this.refracting = true
      this.el.style.backdropFilter = `url(#${this.id})`
    } else {
      this.refracting = false
      this.el.style.backdropFilter = fallback
    }
    ;(this.el.style as CSSStyleDeclaration).setProperty('-webkit-backdrop-filter', fallback)

    this.events.onRender?.(maps, this.refracting)
  }

  destroy(): void {
    this.ro.disconnect()
    cancelAnimationFrame(this.raf)
    this.filterEl?.remove()
    this.highlightEl.remove()
  }

  private schedule(): void {
    cancelAnimationFrame(this.raf)
    this.raf = requestAnimationFrame(() => this.render())
  }

  private buildFilter(maps: GlassFieldMaps, opts: GlassOptions): void {
    const NS = 'http://www.w3.org/2000/svg'
    const defs = ensureSvgRoot().querySelector('defs')!
    if (!this.filterEl) {
      this.filterEl = document.createElementNS(NS, 'filter')
      this.filterEl.setAttribute('id', this.id)
      this.filterEl.setAttribute('color-interpolation-filters', 'sRGB')
      this.filterEl.setAttribute('x', '0')
      this.filterEl.setAttribute('y', '0')
      this.filterEl.setAttribute('width', '100%')
      this.filterEl.setAttribute('height', '100%')
      defs.appendChild(this.filterEl)
    }
    this.filterEl.replaceChildren()

    const cssW = maps.width / maps.scale
    const cssH = maps.height / maps.scale

    const feImage = document.createElementNS(NS, 'feImage')
    feImage.setAttribute('href', mapsToDataUrl(maps.displacement, maps.width, maps.height, this.dispCanvas))
    feImage.setAttribute('x', '0')
    feImage.setAttribute('y', '0')
    feImage.setAttribute('width', String(cssW))
    feImage.setAttribute('height', String(cssH))
    feImage.setAttribute('preserveAspectRatio', 'none')
    feImage.setAttribute('result', 'map')

    const feBlur = document.createElementNS(NS, 'feGaussianBlur')
    feBlur.setAttribute('in', 'SourceGraphic')
    feBlur.setAttribute('stdDeviation', String(opts.blur))
    feBlur.setAttribute('result', 'soft')

    const feDisp = document.createElementNS(NS, 'feDisplacementMap')
    feDisp.setAttribute('in', 'soft')
    feDisp.setAttribute('in2', 'map')
    feDisp.setAttribute('scale', String(maps.maxDisplacement * 2))
    feDisp.setAttribute('xChannelSelector', 'R')
    feDisp.setAttribute('yChannelSelector', 'G')
    feDisp.setAttribute('result', 'bent')

    const feSat = document.createElementNS(NS, 'feColorMatrix')
    feSat.setAttribute('in', 'bent')
    feSat.setAttribute('type', 'saturate')
    feSat.setAttribute('values', String(opts.saturation))

    this.filterEl.append(feImage, feBlur, feDisp, feSat)
  }
}
