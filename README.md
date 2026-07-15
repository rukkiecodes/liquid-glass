# 🔮 Liquid Glass

A small, dependency-free engine that renders **liquid glass** the way light
actually behaves — not a blur-and-tint approximation, but real optics: a signed
distance field shapes the bezel, its gradient gives the surface normal, and
Snell's law bends the backdrop through the slab.

**One physics model, two backends.** The same maths runs on the CPU into an SVG
displacement map on the web, and on the GPU as an SKSL runtime shader on native
(`@shopify/react-native-skia`). The function names match 1:1.

**[▶ Live demo](https://rukkiecodes.github.io/liquid-glass/)**

## How it works — four steps, per pixel

1. **Signed distance field** — a rounded-box SDF gives the distance to the
   nearest edge. Distance drives the bezel height; the SDF gradient is the
   direction the surface tilts (`core/geometry.ts`).
2. **Surface normal** — inside the bezel band the height rises along a `lens`
   (quarter-circle) or `smooth` (smoothstep) profile. The height gradient
   reconstructs the surface normal — steep at the rim, flat in the middle
   (`core/surface.ts`).
3. **Snell refraction** — a downward view ray refracts at that normal by the
   index of refraction and travels `depth` through the slab. The flat plateau
   bends nothing, so the centre of the glass stays perfectly readable
   (`core/refraction.ts`).
4. **Displace & light** — where the bent ray lands is the pixel offset (the
   backdrop shows through, shifted). A Blinn–Phong term adds the bright rim
   highlight that sells the glass.

## Layout

```
core/          platform-agnostic physics (no DOM, no framework)
  geometry.ts    rounded-box SDF + gradient
  surface.ts     bezel profile → surface normal
  refraction.ts  Snell displacement + specular
  rasterize.ts   CPU rasteriser → RGBA displacement + highlight maps (web)
  sksl.ts        the same physics as a Skia SKSL shader (native)
  types.ts       options, defaults, GlassFieldMaps
src/
  liquid-glass.ts  web adapter — maps → <feDisplacementMap> via backdrop-filter
  main.ts          the demo
```

## Using the web adapter

```ts
import { LiquidGlass } from './src/liquid-glass'

const glass = new LiquidGlass(document.querySelector('#card')!, {
  bezelWidth: 18, // px — width of the refractive rim
  depth: 14, // px — slab thickness (how far light travels/bends)
  ior: 1.45, // index of refraction (glass ≈ 1.45–1.52)
  profile: 'lens', // 'lens' (iOS look) | 'smooth'
  blur: 2, // backdrop blur
  saturation: 1.6, // backdrop saturation
  specular: { intensity: 0.65, shininess: 28, lightDir: [-0.45, -0.7, 0.55] },
})

glass.setOptions({ depth: 24 }) // re-renders; resize is observed automatically
```

The element needs a `border-radius` and something behind it to refract. Content
placed inside stays crisp on top.

## Browser support

Only **Chromium** (Chrome, Edge, Brave) currently applies SVG filters inside
`backdrop-filter`, so it gets the real refraction. Safari and Firefox fall back
to blur + saturate (the classic frosted look) while still painting the rim
highlight — the engine detects this and degrades safely. On native the Skia
path runs everywhere, chromatic aberration included.

## Develop

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # → dist/
```

## License

MIT © [rukkiecodes](https://github.com/rukkiecodes)
