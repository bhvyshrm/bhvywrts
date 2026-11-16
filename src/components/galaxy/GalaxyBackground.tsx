"use client"

export function GalaxyBackground() {
  // Pure AMOLED black visual identity: zero coastal wallpaper, zero blue vignettes, pure #000000
  return (
    <div
      className="fixed inset-0 pointer-events-none select-none overflow-hidden -z-10 bg-[#000000]"
      aria-hidden="true"
    />
  )
}
