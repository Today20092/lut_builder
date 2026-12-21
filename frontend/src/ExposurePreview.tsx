import { PreviewDialog } from "./PreviewDialog"
import { ArrowLeft, ArrowRight, Check, Expand } from "lucide-react"
import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { bandRange, formatBandRange } from "./bandScale"
import { exposureReferenceValue, type Setup } from "./editor"
import type { PalettePreview } from "./PaletteEditor"
import { isTypingTarget } from "./keyboard"

export function BandStrip({
  setup,
  minimum,
  maximum,
  expanded = false,
  label = "Exposure band coverage",
}: {
  setup: Setup
  minimum: number
  maximum: number
  expanded?: boolean
  label?: string
}) {
  if (!setup.bands.length && (setup.low_signal_warning || setup.high_signal_warning)) {
    return (
      <div role="img" aria-label={label} className="flex gap-4 text-sm">
        {setup.low_signal_warning && (
          <span className="flex items-center gap-2">
            <span className="size-4 rounded" style={{ backgroundColor: setup.low_signal_hex }} />
            Floor
          </span>
        )}
        {setup.high_signal_warning && (
          <span className="flex items-center gap-2">
            <span className="size-4 rounded" style={{ backgroundColor: setup.high_signal_hex }} />
            Ceiling
          </span>
        )}
      </div>
    )
  }
  const position = (value: number) => Math.max(0, Math.min(1000, ((value - minimum) / (maximum - minimum)) * 1000))
  return (
    <svg
      viewBox="0 0 1000 60"
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
      className={`${expanded ? "h-40" : "h-10"} w-full rounded border bg-muted`}
    >
      {setup.bands.map((band, index) => {
        const [left, right] = bandRange(setup, index).map(position)
        return (
          <rect
            key={index}
            data-preview-band={index + 1}
            x={left}
            y={0}
            width={Math.max(0, right - left)}
            height={60}
            fill={band.color}
          />
        )
      })}
      {minimum <= exposureReferenceValue(setup) && maximum >= exposureReferenceValue(setup) && (
        <line
          x1={position(exposureReferenceValue(setup))}
          x2={position(exposureReferenceValue(setup))}
          y1={0}
          y2={60}
          stroke="currentColor"
          strokeDasharray="5 5"
        />
      )}
    </svg>
  )
}

export function ExposurePreview({
  setup,
  preview,
  minimum,
  maximum,
  unit,
}: {
  setup: Setup
  preview: PalettePreview | null
  minimum: number
  maximum: number
  unit: string
}) {
  const [expanded, setExpanded] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const displayed = preview?.setup ?? setup
  const label = preview
    ? preview.valid
      ? `Previewing ${preview.label}`
      : "Invalid draft · showing current bands"
    : "Current exposure bands"
  const warnings = (
    <span className="grid grid-cols-2" role="status">
      {setup.low_signal_warning && (
        <span
          role="img"
          aria-label="Low signal enabled"
          title="Low signal enabled"
          className="col-start-1 row-start-1 size-3 rounded-full border"
          style={{ backgroundColor: setup.low_signal_hex }}
        />
      )}
      {setup.high_signal_warning && (
        <span
          role="img"
          aria-label="High signal enabled"
          title="High signal enabled"
          className="col-start-2 row-start-1 size-3 justify-self-end rounded-full border"
          style={{ backgroundColor: setup.high_signal_hex }}
        />
      )}
    </span>
  )
  function decide(action: () => void) {
    setExpanded(false)
    action()
  }
  const actions = preview && (
    <div className="flex items-center gap-2">
      <Button type="button" className="flex-1" disabled={!preview.valid} onClick={() => decide(preview.apply)}>
        <Check data-icon="inline-start" aria-hidden="true" />
        Use palette
      </Button>
      <Button type="button" variant="outline" onClick={() => decide(preview.cancel)}>
        Cancel
      </Button>
    </div>
  )
  return (
    <div
      tabIndex={0}
      role="group"
      className="exposure-preview"
      data-draft={preview ? true : undefined}
      aria-label="Persistent exposure preview"
      onKeyDown={(event) => {
        if (
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          isTypingTarget(event.target) ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey
        )
          return
        if (event.key.toLowerCase() === "f" && !expanded) {
          event.preventDefault()
          trigger.current?.click()
        }
        if (event.key === "Escape" && preview && !expanded) {
          event.preventDefault()
          decide(preview.cancel)
        }
      }}
    >
      <p role="status" className={preview ? "text-sm font-semibold" : "sr-only"}>
        {label}
      </p>
      {preview && (
        <>
          <BandStrip setup={displayed} minimum={minimum} maximum={maximum} />
          {(setup.low_signal_warning || setup.high_signal_warning) && warnings}
          <p className="text-xs text-muted-foreground">
            {preview.valid
              ? "Draft only · current bands and downloads are unchanged."
              : "Correct the invalid color before using this palette."}
          </p>
          {actions}
        </>
      )}
      <div className="exposure-caption">
        <span>
          <ArrowLeft aria-hidden="true" />
          Shadows
        </span>
        <span>{unit === "stops" ? "0" : `${exposureReferenceValue(setup).toFixed(1)} IRE`} = Middle gray</span>
        <span>
          Highlights
          <ArrowRight aria-hidden="true" />
        </span>
        <Button
          ref={trigger}
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-haspopup="dialog"
          aria-label="Expand exposure preview"
          title="Expand exposure preview"
          onClick={() => setExpanded(true)}
        >
          <Expand aria-hidden="true" />
        </Button>
      </div>
      <PreviewDialog
        open={expanded}
        onClose={() => setExpanded(false)}
        title="Exposure band preview"
        closeLabel="Close preview"
        returnFocus={trigger}
        className="max-sm:h-dvh max-sm:max-h-dvh max-sm:max-w-none max-sm:rounded-none sm:max-w-3xl"
      >
        <p className="mb-3 text-sm font-medium">{label}</p>
        <BandStrip setup={displayed} minimum={minimum} maximum={maximum} expanded />
        {(setup.low_signal_warning || setup.high_signal_warning) && <div className="mt-2">{warnings}</div>}
        <p className="mt-2 text-xs text-muted-foreground">
          {minimum} to {maximum} {unit}
          {unit === "stops"
            ? " · Reference: 0 stops"
            : ` · Neutral reference: ${exposureReferenceValue(setup).toFixed(1)} IRE`}
          . This shows band positions and widths, not a camera-image verification.
        </p>
        <ul className="my-4 grid gap-2 text-sm">
          {displayed.bands.map((band, index) => (
            <li key={index} className="flex flex-wrap items-center gap-2">
              <span aria-hidden="true" className="size-5 rounded border" style={{ backgroundColor: band.color }} />
              <span>Band {index + 1}</span>
              <span className="font-mono">{band.color}</span>
              <span className="text-xs text-muted-foreground">{formatBandRange(displayed, index)}</span>
            </li>
          ))}
        </ul>
        {preview && (
          <p className="mb-3 text-xs text-muted-foreground">
            Closing this view keeps your draft. Use palette commits it; Cancel keeps the current band colors.
          </p>
        )}
        {actions}
      </PreviewDialog>
    </div>
  )
}
