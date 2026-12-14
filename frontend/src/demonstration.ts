import type { Setup } from "./editor"
import { EDGE_TOLERANCE } from "./lutEngine"

export function overlayForExposure(setup: Setup, exposure: number) {
  if (setup.fill_mode && setup.bands.length) {
    const bands = [...setup.bands].sort((left, right) => left.stop - right.stop)
    return bands.find((band) => exposure < band.stop - EDGE_TOLERANCE)?.color ?? bands.at(-1)!.color
  }
  let color: string | null = null
  for (const band of setup.bands) {
    if (Math.abs(exposure - band.stop) <= band.width + EDGE_TOLERANCE) color = band.color
  }
  return color
}
