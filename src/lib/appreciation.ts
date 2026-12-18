import type { AmbientPalette } from "./ambient-color"

export const APPRECIATION_MIN = 0
export const APPRECIATION_MAX = 1_000_000
export const APPRECIATION_STEP = 1_000
export const APPRECIATION_MILESTONE = 1_000_000

export type ScoreValidationResult =
  | { valid: true; score: number }
  | { valid: false; error: string }

export interface MeterAccent {
  hex: string
  rgbTriplet: string
}

const DEFAULT_METER_ACCENT: MeterAccent = {
  hex: "#d4d4d8",
  rgbTriplet: "212, 212, 216",
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function toHexByte(n: number): string {
  return clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0")
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = clamp(r, 0, 255) / 255
  const gn = clamp(g, 0, 255) / 255
  const bn = clamp(b, 0, 255) / 255

  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  const delta = max - min

  if (delta === 0) return [0, 0, l]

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

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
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

function parseHexColor(hex?: string | null): { r: number; g: number; b: number } | null {
  if (!hex) return null
  const normalized = hex.trim().replace(/^#/, "")
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) return null
  return {
    r: parseInt(normalized.slice(0, 2), 16),
    g: parseInt(normalized.slice(2, 4), 16),
    b: parseInt(normalized.slice(4, 6), 16),
  }
}

function parseTripletColor(triplet?: string | null): { r: number; g: number; b: number } | null {
  if (!triplet) return null
  const parts = triplet.split(",").map((part) => Number(part.trim()))
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null
  return {
    r: clamp(Math.round(parts[0]), 0, 255),
    g: clamp(Math.round(parts[1]), 0, 255),
    b: clamp(Math.round(parts[2]), 0, 255),
  }
}

/**
 * Validates a reader's submitted appreciation score on client or server.
 * Must be a finite integer between 0 and 1,000,000 inclusive.
 */
export function validateAppreciationScore(raw: unknown): ScoreValidationResult {
  if (typeof raw !== "number" || !Number.isFinite(raw) || !Number.isInteger(raw)) {
    return {
      valid: false,
      error: "Appreciation score must be a whole number between 0 and 1,000,000.",
    }
  }

  if (raw < APPRECIATION_MIN || raw > APPRECIATION_MAX) {
    return {
      valid: false,
      error: "Appreciation score must be between 0 and 1,000,000.",
    }
  }

  return { valid: true, score: raw }
}

/**
 * Formats large appreciation values into compact readable strings:
 * 0 -> "0", 25,000 -> "25K", 150,000 -> "150K", 1,000,000 -> "1M".
 */
export function formatAppreciationValue(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0"

  const rounded = Math.round(value)
  if (rounded < 1_000) {
    return String(rounded)
  }

  if (rounded < 1_000_000) {
    const thousands = Math.round((rounded / 1_000) * 10) / 10
    if (thousands >= 1_000) return "1M"
    const formatted = Number.isInteger(thousands)
      ? thousands.toFixed(0)
      : String(thousands)
    return `${formatted}K`
  }

  const millions = Math.round((rounded / 1_000_000) * 100) / 100
  return `${Number(millions.toFixed(2))}M`
}

/**
 * Formats an exact integer score for accessible labels and tooltips.
 */
export function formatAppreciationExact(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0
  return new Intl.NumberFormat("en-US").format(safe)
}

/**
 * Derives a restrained, legible AMOLED-compatible accent colour
 * from the story's ambient palette (or tag accent fallback).
 */
export function deriveAccentFromAmbientPalette(
  palette: AmbientPalette | null | undefined,
  tagAccent?: string | null
): MeterAccent {
  let sourceRgb: { r: number; g: number; b: number } | null = null

  if (palette && !palette.isFallback) {
    sourceRgb = parseTripletColor(palette.primary)
  }

  if (!sourceRgb && tagAccent) {
    sourceRgb = parseHexColor(tagAccent)
  }

  if (!sourceRgb) {
    return DEFAULT_METER_ACCENT
  }

  const [h, s] = rgbToHsl(sourceRgb.r, sourceRgb.g, sourceRgb.b)
  if (s < 0.08) {
    return DEFAULT_METER_ACCENT
  }

  const restrainedSat = clamp(s * 1.15, 0.24, 0.52)
  const readableLight = 0.68
  const rgb = hslToRgb(h, restrainedSat, readableLight)

  return {
    hex: `#${toHexByte(rgb.r)}${toHexByte(rgb.g)}${toHexByte(rgb.b)}`,
    rgbTriplet: `${rgb.r}, ${rgb.g}, ${rgb.b}`,
  }
}
