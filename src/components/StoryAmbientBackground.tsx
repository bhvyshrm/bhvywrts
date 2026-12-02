"use client"

import { memo, useEffect, useMemo, useState, type CSSProperties } from "react"
import {
  FALLBACK_AMBIENT_PALETTE,
  extractAmbientPaletteFromImageUrl,
  type AmbientPalette,
} from "@/lib/ambient-color"

interface StoryAmbientBackgroundProps {
  coverImage?: string | null
  dimmed?: boolean
}

interface ExtractedState {
  url: string
  palette: AmbientPalette
}

function StoryAmbientBackgroundInner({
  coverImage,
  dimmed = false,
}: StoryAmbientBackgroundProps) {
  const normalizedUrl = coverImage?.trim() || null
  const [extracted, setExtracted] = useState<ExtractedState | null>(null)

  useEffect(() => {
    if (!normalizedUrl) return

    let cancelled = false

    extractAmbientPaletteFromImageUrl(normalizedUrl).then((palette) => {
      if (!cancelled) {
        setExtracted({ url: normalizedUrl, palette })
      }
    })

    return () => {
      cancelled = true
    }
  }, [normalizedUrl])

  const palette = useMemo(() => {
    if (!normalizedUrl) return FALLBACK_AMBIENT_PALETTE
    if (extracted && extracted.url === normalizedUrl) {
      return extracted.palette
    }
    return FALLBACK_AMBIENT_PALETTE
  }, [normalizedUrl, extracted])

  const isPaletteReady = !normalizedUrl || extracted?.url === normalizedUrl

  const style = useMemo(
    () =>
      ({
        "--story-ambient-primary": palette.primary,
        "--story-ambient-secondary": palette.secondary,
        "--story-ambient-tertiary": palette.tertiary,
        opacity: isPaletteReady ? (dimmed ? 0.62 : 1) : 0.7,
      }) as CSSProperties,
    [palette, isPaletteReady, dimmed]
  )

  return (
    <div
      aria-hidden="true"
      data-ambient-state={isPaletteReady ? "ready" : "loading"}
      data-ambient-fallback={palette.isFallback ? "true" : "false"}
      data-ambient-primary={palette.primaryHex}
      data-ambient-secondary={palette.secondaryHex}
      className="story-ambient-bg fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
    >
      {/* Secondary #050505 dark base layer */}
      <div className="story-ambient-base absolute inset-0" />

      {/* Cover-derived static CSS radial ambient lighting (opacity-only transition) */}
      <div
        className="story-ambient-glow absolute inset-0 transition-opacity duration-500 ease-out motion-reduce:transition-none"
        style={style}
      />

      {/* Central reading darkness scrim + bottom fade to pure #000000 */}
      <div className="story-ambient-scrim absolute inset-0" />
    </div>
  )
}

export const StoryAmbientBackground = memo(StoryAmbientBackgroundInner)
