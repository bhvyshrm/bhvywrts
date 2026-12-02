export interface RgbColor {
  r: number
  g: number
  b: number
}

export interface AmbientPalette {
  /** Comma-separated RGB triplet (e.g. "81, 50, 31") for CSS rgba(var(--...), alpha) */
  primary: string
  /** Complementary/secondary RGB triplet */
  secondary: string
  /** Deep transitional RGB triplet */
  tertiary: string
  primaryHex: string
  secondaryHex: string
  isFallback: boolean
}

export const FALLBACK_AMBIENT_PALETTE: AmbientPalette = {
  primary: "38, 38, 44",
  secondary: "26, 26, 32",
  tertiary: "18, 18, 22",
  primaryHex: "#26262c",
  secondaryHex: "#1a1a20",
  isFallback: true,
}

const CACHE_PREFIX = "bhvy-ambient-palette:v1:"
const MAX_MEMORY_CACHE_ENTRIES = 100
const EXTRACTION_TIMEOUT_MS = 6000
const SAMPLE_SIZE = 32

const memoryCache = new Map<string, AmbientPalette>()
const inflightCache = new Map<string, Promise<AmbientPalette>>()

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function toHexByte(n: number): string {
  return clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0")
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`
}

export function rgbToTriplet({ r, g, b }: RgbColor): string {
  return `${clamp(Math.round(r), 0, 255)}, ${clamp(Math.round(g), 0, 255)}, ${clamp(Math.round(b), 0, 255)}`
}

/**
 * Converts RGB [0..255] to HSL where h is [0..360), s is [0..1], l is [0..1].
 */
export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = clamp(r, 0, 255) / 255
  const gn = clamp(g, 0, 255) / 255
  const bn = clamp(b, 0, 255) / 255

  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  const delta = max - min

  if (delta === 0) {
    return [0, 0, l]
  }

  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min)

  let h = 0
  if (max === rn) {
    h = (gn - bn) / delta + (gn < bn ? 6 : 0)
  } else if (max === gn) {
    h = (bn - rn) / delta + 2
  } else {
    h = (rn - gn) / delta + 4
  }

  return [(h * 60) % 360, s, l]
}

/**
 * Converts HSL (h [0..360), s [0..1], l [0..1]) back to RGB [0..255].
 */
export function hslToRgb(h: number, s: number, l: number): RgbColor {
  const hn = ((h % 360) + 360) % 360
  const sn = clamp(s, 0, 1)
  const ln = clamp(l, 0, 1)

  if (sn === 0) {
    const v = Math.round(ln * 255)
    return { r: v, g: v, b: v }
  }

  const hueToRgb = (p: number, q: number, t: number): number => {
    let tn = t
    if (tn < 0) tn += 1
    if (tn > 1) tn -= 1
    if (tn < 1 / 6) return p + (q - p) * 6 * tn
    if (tn < 1 / 2) return q
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6
    return p
  }

  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn
  const p = 2 * ln - q
  const hUnit = hn / 360

  return {
    r: Math.round(hueToRgb(p, q, hUnit + 1 / 3) * 255),
    g: Math.round(hueToRgb(p, q, hUnit) * 255),
    b: Math.round(hueToRgb(p, q, hUnit - 1 / 3) * 255),
  }
}

function colorDistance(a: RgbColor, b: RgbColor): number {
  const dr = a.r - b.r
  const dg = a.g - b.g
  const db = a.b - b.b
  return Math.sqrt(dr * dr + dg * dg + db * db)
}

function hueDistance(h1: number, h2: number): number {
  const diff = Math.abs(h1 - h2) % 360
  return diff > 180 ? 360 - diff : diff
}

/**
 * Darkens and desaturates a raw dominant color pair so it forms a quiet,
 * restrained AMOLED-compatible ambient atmosphere without harming contrast.
 */
export function deriveDarkAmbientPalette(
  primaryRaw: RgbColor,
  secondaryRaw?: RgbColor,
  isFallback = false
): AmbientPalette {
  const [h1, s1, l1] = rgbToHsl(primaryRaw.r, primaryRaw.g, primaryRaw.b)
  const isMonochrome = s1 < 0.08

  const primarySat = isMonochrome
    ? Math.min(s1, 0.06)
    : clamp(s1 * 0.62, 0.18, 0.44)
  const primaryLight = isMonochrome
    ? clamp(l1 * 0.38, 0.16, 0.23)
    : clamp(l1 * 0.44, 0.17, 0.27)

  const primaryDark = hslToRgb(h1, primarySat, primaryLight)

  let secH: number
  let secS: number
  let secL: number

  if (secondaryRaw) {
    const [h2, s2, l2] = rgbToHsl(secondaryRaw.r, secondaryRaw.g, secondaryRaw.b)
    const secMonochrome = s2 < 0.08
    secH = secMonochrome && !isMonochrome ? (h1 + 26) % 360 : h2
    secS = secMonochrome && isMonochrome
      ? Math.min(s2, 0.05)
      : clamp((secMonochrome ? s1 : s2) * 0.54, 0.12, 0.36)
    secL = clamp(l2 * 0.36, 0.13, 0.21)
  } else {
    secH = isMonochrome ? h1 : (h1 + 28) % 360
    secS = isMonochrome ? Math.min(primarySat, 0.05) : clamp(primarySat * 0.82, 0.12, 0.34)
    secL = clamp(primaryLight * 0.78, 0.13, 0.20)
  }

  const secondaryDark = hslToRgb(secH, secS, secL)
  const tertiaryDark: RgbColor = {
    r: Math.round((primaryDark.r + secondaryDark.r) * 0.38),
    g: Math.round((primaryDark.g + secondaryDark.g) * 0.38),
    b: Math.round((primaryDark.b + secondaryDark.b) * 0.38),
  }

  return {
    primary: rgbToTriplet(primaryDark),
    secondary: rgbToTriplet(secondaryDark),
    tertiary: rgbToTriplet(tertiaryDark),
    primaryHex: rgbToHex(primaryDark),
    secondaryHex: rgbToHex(secondaryDark),
    isFallback,
  }
}

interface ColorBucket {
  weight: number
  rSum: number
  gSum: number
  bSum: number
}

/**
 * Extracts a darkened, desaturated ambient palette from an RGBA pixel buffer.
 * Pure and safe to run in any JS runtime (browser or tests).
 */
export function extractPaletteFromPixels(
  pixels: Uint8ClampedArray | number[]
): AmbientPalette {
  if (!pixels || pixels.length < 4) {
    return FALLBACK_AMBIENT_PALETTE
  }

  const buckets = new Map<number, ColorBucket>()
  let validPixels = 0

  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const a = pixels[i + 3]
    if (a < 128) continue

    const r = pixels[i]
    const g = pixels[i + 1]
    const b = pixels[i + 2]
    validPixels++

    const [, s, l] = rgbToHsl(r, g, b)

    // Give chromatic midtones higher perceptual weight so dark borders or bright
    // highlights don't wash out the cover's true mood, while still respecting
    // genuinely monochrome covers.
    let weight = 0.65
    if (l < 0.08 || l > 0.94) {
      weight = 0.2
    } else if (s >= 0.14) {
      weight = 0.75 + s * 1.8
    }

    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const existing = buckets.get(key)
    if (existing) {
      existing.weight += weight
      existing.rSum += r * weight
      existing.gSum += g * weight
      existing.bSum += b * weight
    } else {
      buckets.set(key, {
        weight,
        rSum: r * weight,
        gSum: g * weight,
        bSum: b * weight,
      })
    }
  }

  if (validPixels === 0 || buckets.size === 0) {
    return FALLBACK_AMBIENT_PALETTE
  }

  const ranked = Array.from(buckets.values())
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 24)
    .map((bucket) => ({
      weight: bucket.weight,
      color: {
        r: bucket.rSum / bucket.weight,
        g: bucket.gSum / bucket.weight,
        b: bucket.bSum / bucket.weight,
      },
    }))

  const primaryEntry = ranked[0]
  const [primaryHue] = rgbToHsl(
    primaryEntry.color.r,
    primaryEntry.color.g,
    primaryEntry.color.b
  )

  let secondaryColor: RgbColor | undefined
  for (let i = 1; i < ranked.length; i++) {
    const candidate = ranked[i]
    if (candidate.weight < primaryEntry.weight * 0.1) break

    const dist = colorDistance(primaryEntry.color, candidate.color)
    const [candHue, candSat] = rgbToHsl(
      candidate.color.r,
      candidate.color.g,
      candidate.color.b
    )

    if (dist >= 44 || (candSat >= 0.14 && hueDistance(primaryHue, candHue) >= 26)) {
      secondaryColor = candidate.color
      break
    }
  }

  return deriveDarkAmbientPalette(primaryEntry.color, secondaryColor, false)
}

function normalizeCacheKey(imageUrl: string): string {
  return imageUrl.trim()
}

function setMemoryCache(key: string, palette: AmbientPalette): void {
  if (memoryCache.size >= MAX_MEMORY_CACHE_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value
    if (oldestKey !== undefined) {
      memoryCache.delete(oldestKey)
    }
  }
  memoryCache.set(key, palette)
}

function readSessionCache(key: string): AmbientPalette | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.sessionStorage.getItem(`${CACHE_PREFIX}${key}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<AmbientPalette>
    if (
      typeof parsed.primary === "string" &&
      typeof parsed.secondary === "string" &&
      typeof parsed.tertiary === "string" &&
      typeof parsed.primaryHex === "string" &&
      typeof parsed.secondaryHex === "string"
    ) {
      return {
        primary: parsed.primary,
        secondary: parsed.secondary,
        tertiary: parsed.tertiary,
        primaryHex: parsed.primaryHex,
        secondaryHex: parsed.secondaryHex,
        isFallback: Boolean(parsed.isFallback),
      }
    }
  } catch {
    // Ignore storage quota / private mode access errors
  }
  return null
}

function writeSessionCache(key: string, palette: AmbientPalette): void {
  if (typeof window === "undefined" || palette.isFallback) return
  try {
    window.sessionStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(palette))
  } catch {
    // Ignore storage quota / private mode access errors
  }
}

export function getCachedAmbientPalette(
  imageUrl: string | null | undefined
): AmbientPalette | null {
  if (!imageUrl || !imageUrl.trim()) return FALLBACK_AMBIENT_PALETTE
  const key = normalizeCacheKey(imageUrl)

  const fromMemory = memoryCache.get(key)
  if (fromMemory) return fromMemory

  const fromSession = readSessionCache(key)
  if (fromSession) {
    setMemoryCache(key, fromSession)
    return fromSession
  }

  return null
}

export function clearAmbientPaletteCache(): void {
  memoryCache.clear()
  inflightCache.clear()
}

async function decodePixelsFromBlob(blob: Blob): Promise<Uint8ClampedArray | null> {
  if (typeof document === "undefined") return null

  const canvas = document.createElement("canvas")
  canvas.width = SAMPLE_SIZE
  canvas.height = SAMPLE_SIZE
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  if (!ctx) return null

  try {
    if (typeof createImageBitmap === "function") {
      const bitmap = await createImageBitmap(blob)
      try {
        ctx.drawImage(bitmap, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
        return ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data
      } finally {
        bitmap.close()
      }
    }

    const objectUrl = URL.createObjectURL(blob)
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image()
        element.decoding = "async"
        element.onload = () => resolve(element)
        element.onerror = () => reject(new Error("Image decode failed"))
        element.src = objectUrl
      })
      ctx.drawImage(img, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
      return ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data
    } finally {
      URL.revokeObjectURL(objectUrl)
    }
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

/**
 * Extracts and caches the ambient dark color palette for a story cover image URL.
 * SSR-safe, deduplicates concurrent requests, and falls back gracefully on any failure.
 */
export async function extractAmbientPaletteFromImageUrl(
  imageUrl: string | null | undefined
): Promise<AmbientPalette> {
  if (!imageUrl || !imageUrl.trim()) {
    return FALLBACK_AMBIENT_PALETTE
  }

  if (typeof window === "undefined" || typeof document === "undefined") {
    return FALLBACK_AMBIENT_PALETTE
  }

  const key = normalizeCacheKey(imageUrl)
  const cached = getCachedAmbientPalette(key)
  if (cached) {
    return cached
  }

  const inflight = inflightCache.get(key)
  if (inflight) {
    return inflight
  }

  const task = (async (): Promise<AmbientPalette> => {
    const controller =
      typeof AbortController !== "undefined" ? new AbortController() : null
    const timeoutId = controller
      ? window.setTimeout(() => controller.abort(), EXTRACTION_TIMEOUT_MS)
      : null

    try {
      const response = await fetch(key, {
        mode: "cors",
        credentials: "omit",
        signal: controller?.signal,
      })

      if (!response.ok) {
        setMemoryCache(key, FALLBACK_AMBIENT_PALETTE)
        return FALLBACK_AMBIENT_PALETTE
      }

      const blob = await response.blob()
      const pixels = await decodePixelsFromBlob(blob)
      if (!pixels) {
        setMemoryCache(key, FALLBACK_AMBIENT_PALETTE)
        return FALLBACK_AMBIENT_PALETTE
      }

      const palette = extractPaletteFromPixels(pixels)
      setMemoryCache(key, palette)
      writeSessionCache(key, palette)
      return palette
    } catch {
      setMemoryCache(key, FALLBACK_AMBIENT_PALETTE)
      return FALLBACK_AMBIENT_PALETTE
    } finally {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId)
      }
      inflightCache.delete(key)
    }
  })()

  inflightCache.set(key, task)
  return task
}
