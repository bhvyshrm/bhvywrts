import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import {
  FALLBACK_AMBIENT_PALETTE,
  deriveDarkAmbientPalette,
  extractAmbientPaletteFromImageUrl,
  extractPaletteFromPixels,
  getCachedAmbientPalette,
  rgbToHsl,
} from "../src/lib/ambient-color.ts"

const ROOT = process.cwd()

function makeSolidPixels(r, g, b, a = 255, count = 64) {
  const data = new Uint8ClampedArray(count * 4)
  for (let i = 0; i < count; i++) {
    const idx = i * 4
    data[idx] = r
    data[idx + 1] = g
    data[idx + 2] = b
    data[idx + 3] = a
  }
  return data
}

function parseTriplet(triplet) {
  return triplet.split(",").map((v) => Number(v.trim()))
}

test("Color Extraction: warm orange, blue, green, pink, and monochrome covers produce distinct dark AMOLED palettes", () => {
  const amber = extractPaletteFromPixels(makeSolidPixels(232, 122, 36))
  const blue = extractPaletteFromPixels(makeSolidPixels(37, 99, 235))
  const green = extractPaletteFromPixels(makeSolidPixels(46, 125, 50))
  const pink = extractPaletteFromPixels(makeSolidPixels(236, 72, 153))
  const mono = extractPaletteFromPixels(makeSolidPixels(140, 140, 140))

  for (const palette of [amber, blue, green, pink, mono]) {
    assert.equal(palette.isFallback, false)
    const [r, g, b] = parseTriplet(palette.primary)
    const [, s, l] = rgbToHsl(r, g, b)
    // Darkened and desaturated so AMOLED black reading remains comfortable
    assert.ok(l <= 0.30, `Expected dark lightness <= 0.30, got ${l}`)
    assert.ok(s <= 0.48, `Expected restrained saturation <= 0.48, got ${s}`)
  }

  // Verify dominant channel ordering matches each cover tone
  const [ar, ag, ab] = parseTriplet(amber.primary)
  assert.ok(ar > ag && ag > ab, "Warm cover should yield amber-leaning RGB")

  const [br, bg, bb] = parseTriplet(blue.primary)
  assert.ok(bb > br && bb > bg, "Blue cover should yield deep navy/blue RGB")

  const [gr, gg, gb] = parseTriplet(green.primary)
  assert.ok(gg > gr && gg > gb, "Green cover should yield forest-green RGB")

  const [pr, pg, pb] = parseTriplet(pink.primary)
  assert.ok(pr > pg && pb > pg, "Pink cover should yield muted rose RGB")

  const [mr, mg, mb] = parseTriplet(mono.primary)
  assert.ok(
    Math.abs(mr - mg) <= 2 && Math.abs(mg - mb) <= 2,
    "Monochrome cover should yield neutral charcoal/grey RGB"
  )
})

test("Color Extraction: dark background with chromatic focal art preserves focal mood", () => {
  // 70% near-black night sky + 30% warm amber glow
  const pixels = new Uint8ClampedArray(100 * 4)
  for (let i = 0; i < 100; i++) {
    const idx = i * 4
    if (i < 70) {
      pixels[idx] = 8
      pixels[idx + 1] = 8
      pixels[idx + 2] = 10
    } else {
      pixels[idx] = 225
      pixels[idx + 1] = 128
      pixels[idx + 2] = 42
    }
    pixels[idx + 3] = 255
  }

  const palette = extractPaletteFromPixels(pixels)
  const [r, , b] = parseTriplet(palette.primary)
  assert.ok(r > b + 15, "Chromatic focal region should guide ambient warmth over near-black pixels")
})

test("Color Extraction: missing, empty, or transparent images fall back safely and remain SSR-safe", async () => {
  assert.deepEqual(extractPaletteFromPixels(new Uint8ClampedArray(0)), FALLBACK_AMBIENT_PALETTE)
  assert.deepEqual(extractPaletteFromPixels(makeSolidPixels(255, 0, 0, 0)), FALLBACK_AMBIENT_PALETTE)

  // Missing URL & SSR environment (window/document undefined in Node)
  assert.deepEqual(await extractAmbientPaletteFromImageUrl(null), FALLBACK_AMBIENT_PALETTE)
  assert.deepEqual(await extractAmbientPaletteFromImageUrl(""), FALLBACK_AMBIENT_PALETTE)
  assert.deepEqual(
    await extractAmbientPaletteFromImageUrl("https://example.com/cover.jpg"),
    FALLBACK_AMBIENT_PALETTE
  )
  assert.deepEqual(getCachedAmbientPalette(null), FALLBACK_AMBIENT_PALETTE)

  const derived = deriveDarkAmbientPalette({ r: 255, g: 255, b: 255 })
  const [dr, dg, db] = parseTriplet(derived.primary)
  assert.ok(dr < 80 && dg < 80 && db < 80, "Even pure white input must darken into AMOLED range")
})

test("StoryAmbientBackground: static CSS gradients without continuous animations, blur, or scroll listeners", () => {
  const component = fs.readFileSync(
    path.join(ROOT, "src/components/StoryAmbientBackground.tsx"),
    "utf-8"
  )
  const css = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf-8")
  const detail = fs.readFileSync(
    path.join(ROOT, "src/components/StoryDetailView.tsx"),
    "utf-8"
  )

  // Component invariants
  assert.ok(component.includes('aria-hidden="true"'), "Decorative ambient layer must be aria-hidden")
  assert.ok(component.includes("pointer-events-none"), "Ambient layer must not block pointer events")
  assert.ok(component.includes("fixed inset-0"), "Ambient layer must stay fixed behind content")
  assert.ok(component.includes("motion-reduce:transition-none"), "Must respect prefers-reduced-motion")
  assert.ok(!component.includes("addEventListener(\"scroll\""), "Must not attach scroll listeners")
  assert.ok(!component.includes("addEventListener('scroll'"), "Must not attach scroll listeners")
  assert.ok(!component.includes("mousemove"), "Must not attach mouse-following listeners")
  assert.ok(!component.includes("requestAnimationFrame"), "Must not run animation frame loops")
  assert.ok(!component.includes("<canvas"), "Must not render canvas background elements")
  assert.ok(!component.includes("backdrop-blur"), "Must not use heavy backdrop-filter blur")

  // CSS invariants: multi-stop radial gradients, dark scrim, responsive mobile override, no blur
  assert.ok(css.includes(".story-ambient-bg"), "globals.css must define .story-ambient-bg")
  assert.ok(css.includes(".story-ambient-base"), "globals.css must define .story-ambient-base")
  assert.ok(css.includes(".story-ambient-glow"), "globals.css must define .story-ambient-glow")
  assert.ok(css.includes(".story-ambient-scrim"), "globals.css must define .story-ambient-scrim")
  assert.ok(css.includes("#050505"), "Secondary dark layer #050505 must be present")

  // StoryDetailView integration
  assert.ok(
    detail.includes("<StoryAmbientBackground coverImage={story.coverImage}"),
    "StoryDetailView must pass story.coverImage into StoryAmbientBackground"
  )
  assert.ok(
    detail.includes("overflow-x-clip"),
    "StoryDetailView must prevent horizontal overflow without breaking sticky sidebar"
  )
})
