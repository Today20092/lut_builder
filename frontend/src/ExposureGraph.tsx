import {
  Fragment,
  useEffect,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react"
import { Badge } from "@/components/ui/badge"
import { bandLabels, bandRange, formatExposure } from "./bandScale"
import { isTypingTarget } from "./keyboard"
import {
  bandId,
  contrastTextColor,
  exposureReferenceValue,
  resizeBandWidth,
  snapBandValue,
  stepBandValue,
  type Setup,
} from "./editor"

export function ExposureGraph({
  setup,
  preview,
  increment,
  selectedBand,
  onSelect,
  onFocusSelect = onSelect,
  onChange,
  onWidthChange,
  onEditStart,
  onEditEnd,
  onEditColor,
  onRemove,
}: {
  setup: Setup
  preview: { minimum: number; maximum: number; unit: string }
  increment: number
  selectedBand: number
  onSelect: (index: number) => void
  onFocusSelect?: (index: number) => void
  onChange: (index: number, stop: number) => void
  onWidthChange: (index: number, width: number) => void
  onEditStart?: () => void
  onEditEnd?: () => void
  onEditColor?: (index: number) => void
  onRemove?: (index: number) => void
}) {
  const graph = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef<{ index: number; removedId?: number } | null>(null)
  function focusBand(index: number) {
    const control = graph.current?.querySelector<HTMLButtonElement>(`[data-band-center="${index}"]`)
    pendingFocus.current = control ? null : { index }
    control?.focus()
  }
  useEffect(() => {
    const pending = pendingFocus.current
    if (!pending || setup.bands.some((band) => bandId(band) === pending.removedId)) return
    const index = Math.min(pending.index, setup.bands.length - 1)
    const control = graph.current?.querySelector<HTMLButtonElement>(`[data-band-center="${index}"]`)
    ;(control ?? graph.current)?.focus()
    pendingFocus.current = null
  }, [setup.bands, selectedBand])
  // The colored bands and numbers are not focusable: they hand focus to the band's handle.
  const pressBand = (index: number) => ({
    onPointerDown() {
      // Selecting another band unmounts an open color picker before it reports closing.
      onEditEnd?.()
      onSelect(index)
      focusBand(index)
    },
    // The default action would move focus away from the handle again.
    onMouseDown: (event: MouseEvent) => event.preventDefault(),
  })
  const position = (value: number) =>
    Math.max(0, Math.min(100, ((value - preview.minimum) / (preview.maximum - preview.minimum)) * 100))
  const bounds =
    setup.band_mode === "ire" ? ([preview.minimum, preview.maximum] as const) : ([-Infinity, Infinity] as const)
  const interactiveBands = setup.fill_mode ? setup.bands.slice(0, -1) : setup.bands
  const fillBands = setup.fill_mode ? [...setup.bands].sort((a, b) => a.stop - b.stop) : []
  const belowIndexes = interactiveBands.flatMap((band, index) => (band.stop < preview.minimum ? [index] : []))
  const aboveIndexes = interactiveBands.flatMap((band, index) => (band.stop > preview.maximum ? [index] : []))
  const tickStep = Math.max(1, Math.ceil((preview.maximum - preview.minimum) / 14))
  const ticks =
    setup.band_mode === "stops"
      ? [
          ...new Set([
            preview.minimum,
            ...Array.from(
              { length: Math.floor(preview.maximum / tickStep) - Math.ceil(preview.minimum / tickStep) + 1 },
              (_, index) => (Math.ceil(preview.minimum / tickStep) + index) * tickStep,
            ),
            preview.maximum,
          ]),
        ]
      : Array.from({ length: 11 }, (_, index) => index * 10)
  const selectedRange = setup.bands[selectedBand] && bandRange(setup, selectedBand).map(position)
  const reference = exposureReferenceValue(setup)

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return
    const direction =
      event.key === "ArrowUp" || event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowDown" || event.key === "ArrowLeft"
          ? -1
          : null
    if (direction === null) return
    event.preventDefault()
    onSelect(index)
    onChange(index, stepBandValue(setup.bands[index].stop, direction, increment * (event.shiftKey ? 10 : 1), ...bounds))
  }

  function handlePointerMove(event: PointerEvent<HTMLButtonElement>, index: number) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId) || !graph.current) return
    const graphBounds = graph.current.getBoundingClientRect()
    const ratio = (event.clientX - graphBounds.left) / graphBounds.width
    const value = preview.minimum + ratio * (preview.maximum - preview.minimum)
    onChange(index, snapBandValue(value, increment, ...bounds))
  }

  function handleWidthPointerMove(event: PointerEvent<HTMLButtonElement>, index: number) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    const graphBounds = event.currentTarget.parentElement!.getBoundingClientRect()
    const ratio = (event.clientX - graphBounds.left) / graphBounds.width
    const edge = preview.minimum + ratio * (preview.maximum - preview.minimum)
    onWidthChange(index, resizeBandWidth(setup.bands[index].stop, edge))
  }

  return (
    <div className="grid">
      <div className="exposure-band-labels" aria-hidden="true">
        {bandLabels(setup, selectedBand, preview.minimum, preview.maximum).map((label) => (
          <span
            key={label.index}
            data-selected={label.index === selectedBand || undefined}
            style={{ left: `${label.position}%` }}
            {...pressBand(label.index)}
          >
            {label.index + 1}
          </span>
        ))}
      </div>
      <div
        ref={graph}
        tabIndex={setup.bands.length ? -1 : 0}
        role="group"
        data-exposure-graph
        aria-keyshortcuts="Delete Backspace Alt+ArrowLeft Alt+ArrowRight"
        // Cancelling a removal returns focus here, so a later removal elsewhere must not move it.
        onFocus={() => {
          pendingFocus.current = null
        }}
        onKeyDown={(event) => {
          if (
            event.defaultPrevented ||
            event.nativeEvent.isComposing ||
            isTypingTarget(event.target) ||
            event.ctrlKey ||
            event.metaKey
          )
            return
          if (
            event.altKey &&
            !event.shiftKey &&
            (event.key === "ArrowLeft" || event.key === "ArrowRight") &&
            setup.bands.length
          ) {
            event.preventDefault()
            const next = Math.max(
              0,
              Math.min(setup.bands.length - 1, selectedBand + (event.key === "ArrowLeft" ? -1 : 1)),
            )
            onSelect(next)
            focusBand(next)
          } else if (!event.altKey && !event.shiftKey && (event.key === "Delete" || event.key === "Backspace")) {
            event.preventDefault()
            if (event.repeat || !onRemove || !setup.bands[selectedBand] || (setup.fill_mode && setup.bands.length <= 2))
              return
            pendingFocus.current = { index: selectedBand, removedId: bandId(setup.bands[selectedBand]) }
            onRemove(selectedBand)
          }
        }}
        className={`relative isolate flex touch-none rounded-md border bg-no-repeat bg-clip-padding ${setup.fill_mode ? "" : "exposure-ramp"}`}
        style={
          {
            "--exposure-reference": `${position(reference)}%`,
            backgroundColor: fillBands[0]?.color,
            backgroundImage:
              fillBands.length > 1
                ? `linear-gradient(to right, ${fillBands.map((band, index) => `${band.color} ${index === 0 ? 0 : position(fillBands[index - 1].stop)}% ${index === fillBands.length - 1 ? 100 : position(band.stop)}%`).join(",")})`
                : undefined,
          } as CSSProperties
        }
        onPointerUp={onEditEnd}
        onPointerCancel={onEditEnd}
        onLostPointerCapture={onEditEnd}
        aria-label={`Editable exposure graph from ${preview.minimum} to ${preview.maximum} ${preview.unit}`}
      >
        {setup.band_mode === "ire" && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 z-[1] border-l border-dashed border-current"
            style={{ left: `${position(reference)}%` }}
          />
        )}
        {setup.fill_mode &&
          fillBands.map((band, index) => {
            const left = index === 0 ? 0 : position(fillBands[index - 1].stop)
            const right = index === fillBands.length - 1 ? 100 : position(band.stop)
            return (
              <button
                key={`fill-color-${bandId(band)}`}
                type="button"
                aria-label={`Edit fill color ${index + 1}`}
                title="Double-click to edit color; Enter or Space also opens the picker"
                data-band-center={index === setup.bands.length - 1 ? index : undefined}
                onFocus={() => onFocusSelect(index)}
                className="absolute inset-y-0 bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-foreground"
                style={{ left: `${left}%`, width: `${right - left}%` }}
                onClick={(event) => {
                  onSelect(index)
                  if (event.detail === 0) onEditColor?.(index)
                }}
                onDoubleClick={() => onEditColor?.(index)}
              />
            )
          })}
        {setup.low_signal_warning && (
          <Badge
            className="pointer-events-none absolute bottom-1 left-1 z-30 shadow"
            style={{ backgroundColor: setup.low_signal_hex, color: contrastTextColor(setup.low_signal_hex) }}
            title="Low recorded-signal warning is enabled; shadow detail may be buried in noise"
          >
            Low signal
          </Badge>
        )}
        {setup.high_signal_warning && (
          <Badge
            className="pointer-events-none absolute bottom-1 right-1 z-30 shadow"
            style={{ backgroundColor: setup.high_signal_hex, color: contrastTextColor(setup.high_signal_hex) }}
            title="High recorded-signal warning is enabled; one or more recorded channels may be clipped"
          >
            High signal
          </Badge>
        )}
        {ticks
          .filter((tick) => !setup.fill_mode || tick === reference)
          .map((tick) => (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 border-l border-white/35 mix-blend-difference"
              data-scale-guide={tick}
              key={`guide-${tick}`}
              style={{ left: `${position(tick)}%` }}
            />
          ))}
        {belowIndexes.length > 0 && (
          <button
            type="button"
            className="absolute left-1 top-1 z-20 min-h-6 rounded bg-background/90 px-1 text-xs font-medium"
            aria-label={`${belowIndexes.length} bands below the visible range`}
            onClick={() => onSelect(belowIndexes[0])}
          >
            ← {belowIndexes.length} outside
          </button>
        )}
        {aboveIndexes.length > 0 && (
          <button
            type="button"
            className="absolute right-1 top-1 z-20 min-h-6 rounded bg-background/90 px-1 text-xs font-medium"
            aria-label={`${aboveIndexes.length} bands above the visible range`}
            onClick={() => onSelect(aboveIndexes[0])}
          >
            {aboveIndexes.length} outside →
          </button>
        )}
        {!setup.fill_mode &&
          setup.bands.map((band, index) => {
            const left = position(band.stop - band.width)
            const right = position(band.stop + band.width)
            return (
              <span
                aria-hidden="true"
                className="absolute inset-y-0"
                data-band-width={index}
                {...pressBand(index)}
                key={`width-${index}`}
                style={{
                  backgroundColor: band.color,
                  left: `${left}%`,
                  width: `${right - left}%`,
                }}
              />
            )
          })}
        {selectedRange && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-y-1 z-[2] rounded-xs border-2 border-white outline-2 outline-black"
            style={{
              left: `${selectedRange[0]}%`,
              width: `${selectedRange[1] - selectedRange[0]}%`,
            }}
          />
        )}
        {setup.bands.map((band, index) => {
          if (setup.fill_mode && index === setup.bands.length - 1) return null
          const below = band.stop < preview.minimum
          const above = band.stop > preview.maximum
          const edge = below || above
          return (
            <Fragment key={bandId(band)}>
              {!setup.fill_mode &&
                [-1, 1].map((side) => (
                  <button
                    aria-label={`Resize ${side < 0 ? "left" : "right"} edge of band ${index + 1}`}
                    aria-valuemin={0.1}
                    aria-valuemax={Math.max(preview.maximum - preview.minimum, band.width)}
                    aria-valuenow={band.width}
                    aria-valuetext={`${Number((band.width * 2).toFixed(6))} ${preview.unit} total width`}
                    className={`absolute inset-y-0 z-20 w-3 -translate-x-1/2 cursor-ew-resize bg-transparent outline-none after:absolute after:top-1/2 after:left-1/2 after:h-8 after:w-1.5 after:-translate-1/2 after:rounded-full after:bg-white after:outline-1 after:outline-black hover:after:opacity-100 focus-visible:after:opacity-100 ${selectedBand === index ? "" : "after:opacity-0"}`}
                    key={`${bandId(band)}-${side}`}
                    role="slider"
                    style={{
                      left: `${position(band.stop + side * band.width)}%`,
                      zIndex: selectedBand === index ? 30 : undefined,
                    }}
                    type="button"
                    onFocus={() => onFocusSelect(index)}
                    onKeyDown={(event) => {
                      if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return
                      const direction =
                        event.key === "ArrowRight" || event.key === "ArrowUp"
                          ? 1
                          : event.key === "ArrowLeft" || event.key === "ArrowDown"
                            ? -1
                            : 0
                      if (!direction) return
                      event.preventDefault()
                      onSelect(index)
                      onWidthChange(
                        index,
                        Math.max(0.1, Number((band.width + direction * side * (event.shiftKey ? 1 : 0.1)).toFixed(6))),
                      )
                    }}
                    onPointerDown={(event) => {
                      onEditStart?.()
                      onSelect(index)
                      event.currentTarget.setPointerCapture(event.pointerId)
                    }}
                    onPointerMove={(event) => handleWidthPointerMove(event, index)}
                  />
                ))}
              {(!edge || selectedBand === index) && (
                <button
                  key={`handle-${bandId(band)}`}
                  data-band-center={index}
                  type="button"
                  className={
                    setup.fill_mode
                      ? `absolute inset-y-0 z-10 w-6 -translate-x-1/2 cursor-ew-resize bg-transparent after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:bg-white after:outline after:outline-1 after:outline-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selectedBand === index ? "after:w-1" : ""}`
                      : `absolute z-10 size-4 cursor-ew-resize rounded-full after:absolute after:top-1/2 after:left-1/2 after:size-2 after:-translate-1/2 after:rounded-full after:bg-white after:outline-1 after:outline-black hover:after:opacity-100 ${selectedBand === index ? "" : "after:opacity-0"}`
                  }
                  style={{
                    left: `${position(band.stop)}%`,
                    zIndex: selectedBand === index ? 40 : undefined,
                    ...(setup.fill_mode
                      ? {}
                      : {
                          top: edge ? "70%" : "50%",
                          transform: edge ? `translate(${below ? "0" : "-100%"}, -50%)` : "translate(-50%, -50%)",
                        }),
                  }}
                  role="slider"
                  aria-label={
                    setup.fill_mode
                      ? `Boundary between colors ${index + 1} and ${index + 2}`
                      : `Band ${index + 1} center`
                  }
                  aria-valuemin={Math.min(preview.minimum, band.stop)}
                  aria-valuemax={Math.max(preview.maximum, band.stop)}
                  aria-valuenow={band.stop}
                  aria-valuetext={`${band.stop} ${preview.unit}${edge ? ", outside visible range" : ""}`}
                  title={`${band.stop} ${preview.unit}${edge ? " · outside visible range" : " · drag to move"}`}
                  onClick={() => onSelect(index)}
                  onFocus={() => onFocusSelect(index)}
                  onKeyDown={(event) => handleKeyDown(event, index)}
                  onPointerDown={(event) => {
                    onEditStart?.()
                    onSelect(index)
                    event.currentTarget.setPointerCapture(event.pointerId)
                  }}
                  onPointerMove={(event) => handlePointerMove(event, index)}
                ></button>
              )}
            </Fragment>
          )
        })}
      </div>
      <div className="exposure-scale" data-exposure-scale aria-hidden="true">
        {ticks.map((tick) => (
          <span key={tick} style={{ left: `${position(tick)}%` }}>
            {formatExposure(tick, preview.unit)}
          </span>
        ))}
      </div>
    </div>
  )
}
