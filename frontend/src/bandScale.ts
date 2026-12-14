import type { Setup } from "./editor.ts"

type BandSetup = Pick<Setup, "bands" | "fill_mode">

/** Exposure covered by a band. Fill's outer colors have no limit. */
export function bandRange({ bands, fill_mode }: BandSetup, index: number): readonly [number, number] {
  const band = bands[index]
  if (!fill_mode) return [band.stop - band.width, band.stop + band.width]
  return [index === 0 ? -Infinity : bands[index - 1].stop, index === bands.length - 1 ? Infinity : band.stop]
}

export function formatExposure(value: number, unit: string) {
  if (!Number.isFinite(value)) return value < 0 ? "−∞" : "+∞"
  const rounded = Number(value.toFixed(3))
  return `${rounded < 0 ? "−" : rounded > 0 && unit === "stops" ? "+" : ""}${Math.abs(rounded)}`
}

export function formatBandRange(setup: BandSetup & Pick<Setup, "band_mode">, index: number) {
  const unit = setup.band_mode === "ire" ? "IRE" : "stops"
  const [low, high] = bandRange(setup, index)
  return `${formatExposure(low, unit)} to ${formatExposure(high, unit)} ${unit}`
}

// Percent of the scale: room for a two-digit number at the narrowest phone width.
const labelGap = 5

/** Number positions above the scale. Crowded numbers drop out, never the selected one. */
export function bandLabels(setup: BandSetup, selected: number, minimum: number, maximum: number) {
  const labels = setup.bands.flatMap((band, index) => {
    const [low, high] = setup.fill_mode ? bandRange(setup, index) : [band.stop, band.stop]
    if (high < minimum || low > maximum) return []
    const center = (Math.max(low, minimum) + Math.min(high, maximum)) / 2
    return [{ index, position: ((center - minimum) / (maximum - minimum)) * 100 }]
  })
  const shown = labels.filter(({ index }) => index === selected)
  for (const label of labels)
    if (shown.every(({ position }) => Math.abs(position - label.position) >= labelGap)) shown.push(label)
  return shown
}
