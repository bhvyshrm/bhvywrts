"use client"

import { useEffect, useMemo, useState, type CSSProperties } from "react"
import { Check, Loader2 } from "lucide-react"
import {
  FALLBACK_AMBIENT_PALETTE,
  extractAmbientPaletteFromImageUrl,
  type AmbientPalette,
} from "@/lib/ambient-color"
import {
  APPRECIATION_MAX,
  APPRECIATION_MILESTONE,
  APPRECIATION_MIN,
  APPRECIATION_STEP,
  deriveAccentFromAmbientPalette,
  formatAppreciationExact,
  formatAppreciationValue,
} from "@/lib/appreciation"
import { cn } from "@/lib/utils"

interface StoryAppreciationMeterProps {
  slug: string
  coverImage?: string | null
  tagAccent?: string | null
  className?: string
}

export function StoryAppreciationMeter({
  slug,
  coverImage,
  tagAccent,
  className,
}: StoryAppreciationMeterProps) {
  const [selectedScore, setSelectedScore] = useState<number>(0)
  const [totalAppreciation, setTotalAppreciation] = useState<number | null>(null)
  const [alreadySubmitted, setAlreadySubmitted] = useState<boolean>(false)
  const [submittedScore, setSubmittedScore] = useState<number | null>(null)
  const [justSubmitted, setJustSubmitted] = useState<boolean>(false)
  const [loadedSlug, setLoadedSlug] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState<boolean>(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [loadFailed, setLoadFailed] = useState<boolean>(false)
  const [paletteState, setPaletteState] = useState<{
    url: string
    palette: AmbientPalette
  } | null>(null)

  const normalizedCoverUrl = coverImage?.trim() || null

  // Share the cached cover palette extracted by StoryAmbientBackground
  useEffect(() => {
    if (!normalizedCoverUrl) return

    let cancelled = false
    extractAmbientPaletteFromImageUrl(normalizedCoverUrl).then((palette) => {
      if (!cancelled) {
        setPaletteState({ url: normalizedCoverUrl, palette })
      }
    })

    return () => {
      cancelled = true
    }
  }, [normalizedCoverUrl])

  // Fetch shared community total & whether this visitor already submitted (once per slug, no polling)
  useEffect(() => {
    if (!slug) return

    let cancelled = false

    async function loadAppreciation() {
      try {
        const res = await fetch(`/api/stories/${encodeURIComponent(slug)}/appreciation`, {
          cache: "no-store",
        })
        const data = await res.json().catch(() => null)

        if (cancelled) return

        if (!res.ok || !data) {
          setLoadFailed(true)
          setLoadedSlug(slug)
          return
        }

        setLoadFailed(false)
        setTotalAppreciation(
          typeof data.totalAppreciation === "number" ? data.totalAppreciation : 0
        )
        const hasSubmitted = Boolean(data.alreadySubmitted)
        setAlreadySubmitted(hasSubmitted)
        if (hasSubmitted && typeof data.userScore === "number") {
          setSubmittedScore(data.userScore)
          setSelectedScore(data.userScore)
        } else {
          setSubmittedScore(null)
        }
        setLoadedSlug(slug)
      } catch {
        if (!cancelled) {
          setLoadFailed(true)
          setLoadedSlug(slug)
        }
      }
    }

    loadAppreciation()
    return () => {
      cancelled = true
    }
  }, [slug])

  const loading = loadedSlug !== slug

  const meterAccent = useMemo(() => {
    const activePalette =
      normalizedCoverUrl && paletteState?.url === normalizedCoverUrl
        ? paletteState.palette
        : FALLBACK_AMBIENT_PALETTE
    return deriveAccentFromAmbientPalette(activePalette, tagAccent)
  }, [normalizedCoverUrl, paletteState, tagAccent])

  const cssVars = useMemo(
    () =>
      ({
        "--meter-accent": meterAccent.hex,
        "--meter-accent-rgb": meterAccent.rgbTriplet,
      }) as CSSProperties,
    [meterAccent]
  )

  const sliderPercent = Math.min(
    100,
    Math.max(0, (selectedScore / APPRECIATION_MAX) * 100)
  )

  const milestonePercent =
    totalAppreciation !== null
      ? Math.min(100, Math.max(0, (totalAppreciation / APPRECIATION_MILESTONE) * 100))
      : 0

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting || loading || alreadySubmitted) return

    setSubmitting(true)
    setErrorMessage(null)

    try {
      const res = await fetch(`/api/stories/${encodeURIComponent(slug)}/appreciation`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ score: selectedScore }),
      })

      const data = await res.json().catch(() => null)

      if (res.status === 409 && data) {
        // Server confirmed this reader already submitted earlier
        setAlreadySubmitted(true)
        if (typeof data.userScore === "number") {
          setSubmittedScore(data.userScore)
          setSelectedScore(data.userScore)
        }
        if (typeof data.totalAppreciation === "number") {
          setTotalAppreciation(data.totalAppreciation)
        }
        setErrorMessage(null)
        setSubmitting(false)
        return
      }

      if (!res.ok || !data) {
        setErrorMessage(
          data?.error || "Could not record your appreciation right now. Please try again."
        )
        setSubmitting(false)
        return
      }

      // Update UI only after server confirmation
      if (typeof data.totalAppreciation === "number") {
        setTotalAppreciation(data.totalAppreciation)
      }
      const confirmedScore =
        typeof data.userScore === "number" ? data.userScore : selectedScore
      setSubmittedScore(confirmedScore)
      setSelectedScore(confirmedScore)
      setAlreadySubmitted(true)
      setJustSubmitted(true)
      setLoadFailed(false)
      setSubmitting(false)
    } catch {
      setErrorMessage("Network error while saving your score. Please try again.")
      setSubmitting(false)
    }
  }

  const displayedTotal = totalAppreciation ?? 0
  const totalUnitLabel = displayedTotal === 1 ? "point" : "points"

  return (
    <section
      aria-labelledby="story-appreciation-heading"
      style={cssVars}
      className={cn(
        "mt-12 md:mt-16 max-w-[460px] mx-auto rounded-[22px] bg-[#0A0A0A] border border-white/10 px-5 py-5 sm:px-6 transition-colors duration-200 motion-reduce:transition-none",
        className
      )}
    >
      <form onSubmit={handleSubmit} noValidate>
        {/* Header & Personal Score Readout */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="story-appreciation-heading"
              className="font-[var(--font-instrument-serif)] text-xl sm:text-[22px] text-white leading-snug tracking-tight"
            >
              How much did you like this story?
            </h2>
            <p className="mt-1 text-[11px] text-[#777777] font-[var(--font-grotesk)] leading-relaxed">
              Your personal appreciation score — one rating per reader.
            </p>
          </div>

          <div className="shrink-0 text-right">
            <span className="block text-[10px] uppercase tracking-[0.16em] text-[#777777] font-[var(--font-grotesk)]">
              Your score
            </span>
            <output
              htmlFor={`appreciation-range-${slug}`}
              aria-live="polite"
              title={`${formatAppreciationExact(selectedScore)} appreciation`}
              className="block mt-0.5 text-base sm:text-lg font-medium tabular-nums font-[var(--font-grotesk)]"
              style={{ color: meterAccent.hex }}
            >
              {formatAppreciationValue(selectedScore)}
            </output>
          </div>
        </div>

        {/* Compact Horizontal Slider */}
        <div className="mt-4">
          <div className="relative h-11 flex items-center">
            {/* Base track */}
            <div
              aria-hidden="true"
              className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden pointer-events-none"
            >
              <div
                className="h-full rounded-full transition-[width] duration-75 ease-out motion-reduce:transition-none"
                style={{
                  width: `${sliderPercent}%`,
                  backgroundColor: meterAccent.hex,
                  opacity: alreadySubmitted ? 0.72 : 0.9,
                }}
              />
            </div>

            <input
              id={`appreciation-range-${slug}`}
              type="range"
              min={APPRECIATION_MIN}
              max={APPRECIATION_MAX}
              step={APPRECIATION_STEP}
              value={selectedScore}
              disabled={alreadySubmitted || submitting || loading}
              onChange={(e) => {
                setSelectedScore(Number(e.target.value))
                if (errorMessage) setErrorMessage(null)
              }}
              aria-label="How much did you like this story?"
              aria-valuemin={APPRECIATION_MIN}
              aria-valuemax={APPRECIATION_MAX}
              aria-valuenow={selectedScore}
              aria-valuetext={`${formatAppreciationValue(selectedScore)} (${formatAppreciationExact(selectedScore)})`}
              className="appreciation-slider absolute inset-0 w-full h-11 m-0"
            />
          </div>

          <div
            aria-hidden="true"
            className="flex items-center justify-between text-[10px] text-[#666666] font-[var(--font-grotesk)] tabular-nums -mt-1"
          >
            <span>0</span>
            <span>250K</span>
            <span>500K</span>
            <span>750K</span>
            <span>1M</span>
          </div>
        </div>

        {/* Submit Action or Confirmation */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          {alreadySubmitted ? (
            <div className="inline-flex items-center gap-2 text-xs text-[#B3B3B3] font-[var(--font-grotesk)]">
              <span
                className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: `rgba(${meterAccent.rgbTriplet}, 0.16)`,
                  color: meterAccent.hex,
                }}
              >
                <Check className="w-3 h-3" />
              </span>
              <span>
                {justSubmitted
                  ? `Thank you for your ${formatAppreciationValue(submittedScore ?? selectedScore)} appreciation.`
                  : `You gave ${formatAppreciationValue(submittedScore ?? selectedScore)} appreciation.`}
              </span>
            </div>
          ) : (
            <button
              type="submit"
              disabled={submitting || loading}
              className={cn(
                "h-10 px-4 rounded-full text-xs font-[var(--font-grotesk)] font-medium",
                "inline-flex items-center justify-center gap-2 transition-colors duration-150",
                "bg-white text-black hover:bg-neutral-200 active:scale-[0.98]",
                "disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60"
              )}
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-black" />
                  <span>Submitting...</span>
                </>
              ) : (
                <span>Give appreciation</span>
              )}
            </button>
          )}

          <span className="text-[11px] text-[#666666] font-[var(--font-grotesk)] tabular-nums">
            {formatAppreciationExact(selectedScore)} / 1,000,000
          </span>
        </div>

        {/* Inline Error Message */}
        {errorMessage && (
          <p
            role="alert"
            className="mt-3 text-xs text-red-400/90 font-[var(--font-grotesk)]"
          >
            {errorMessage}
          </p>
        )}
      </form>

      {/* Shared Community Appreciation Total & Milestone */}
      <div className="mt-4 pt-3.5 border-t border-white/[0.08]">
        {loading ? (
          <p className="text-xs text-[#777777] font-[var(--font-grotesk)]">
            Loading community appreciation...
          </p>
        ) : loadFailed ? (
          <p className="text-xs text-[#777777] font-[var(--font-grotesk)]">
            Community appreciation is temporarily unavailable.
          </p>
        ) : (
          <>
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-xs text-[#B3B3B3] font-[var(--font-grotesk)] leading-relaxed">
                Readers have given this story{" "}
                <span className="text-white font-medium tabular-nums">
                  {formatAppreciationValue(displayedTotal)}
                </span>{" "}
                appreciation {totalUnitLabel}.
              </p>
            </div>

            {/* Subtle 1M milestone progress bar */}
            <div className="mt-2.5 flex items-center gap-2.5">
              <div
                role="progressbar"
                aria-label="Community appreciation progress toward 1 million milestone"
                aria-valuemin={0}
                aria-valuemax={APPRECIATION_MILESTONE}
                aria-valuenow={Math.min(displayedTotal, APPRECIATION_MILESTONE)}
                className="flex-1 h-[3px] rounded-full bg-white/[0.06] overflow-hidden"
              >
                <div
                  className="h-full rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none"
                  style={{
                    width: `${milestonePercent}%`,
                    backgroundColor: meterAccent.hex,
                    opacity: 0.75,
                  }}
                />
              </div>
              <span className="text-[10px] text-[#666666] font-[var(--font-grotesk)] tabular-nums shrink-0">
                {displayedTotal >= APPRECIATION_MILESTONE
                  ? "1M milestone reached"
                  : `${formatAppreciationValue(displayedTotal)} / 1M`}
              </span>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
