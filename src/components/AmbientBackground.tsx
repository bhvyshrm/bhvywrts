"use client"

interface AmbientBackgroundProps {
  coverImage?: string | null
}

export function AmbientBackground({ coverImage: _coverImage }: AmbientBackgroundProps = {}) {
  // Pure AMOLED black visual identity: zero wallpaper or overlay gradients rendered
  return null
}
