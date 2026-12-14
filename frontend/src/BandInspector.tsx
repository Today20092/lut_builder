import { useState, type PointerEvent, type ReactNode, type Ref } from "react"
import { ChevronDown, Plus, Trash2, Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Empty, EmptyDescription } from "@/components/ui/empty"
import { Field, FieldGroup, FieldTitle } from "@/components/ui/field"
import { Slider } from "@/components/ui/slider"
import { BandNumberInput } from "./BandNumberInput"
import { formatBandRange } from "./bandScale"
import { ColorPicker } from "./ColorPicker"
import { bandId, contrastTextColor, updateBand, updateFillBoundary, type Setup } from "./editor"
import { useMobileWorkspace } from "./workspaceNavigation"

type Scale = { minimum: number; maximum: number; unit: string }

/** Edits one selected band. Every value has an exact field; sliders are the quick alternative. */
export function BandInspector({
  setup,
  scale,
  selectedBand,
  increment,
  disabled,
  colorTriggerRef,
  onSelect,
  onEdit,
  onEditStart,
  onEditEnd,
  onAdd,
  onRemove,
  status,
}: {
  setup: Setup
  scale: Scale
  selectedBand: number
  increment: number
  disabled: boolean
  colorTriggerRef: Ref<HTMLButtonElement>
  onSelect: (index: number) => void
  onEdit: (edit: (current: Setup) => Setup, selection: number) => void
  onEditStart: () => void
  onEditEnd: () => void
  onAdd: () => void
  onRemove: (index: number) => void
  status: ReactNode
}) {
  const mobile = useMobileWorkspace()
  const [expanded, setExpanded] = useState(true)
  const band = setup.bands[selectedBand]
  const name = `Band ${selectedBand + 1}`
  const { unit } = scale
  const ire = setup.band_mode === "ire"
  const lastFill = setup.fill_mode && selectedBand === setup.bands.length - 1
  const move = (stop: number) =>
    onEdit(
      (current) =>
        setup.fill_mode ? updateFillBoundary(current, selectedBand, stop) : updateBand(current, selectedBand, { stop }),
      selectedBand,
    )
  const resize = (width: number) =>
    onEdit((current) => updateBand(current, selectedBand, { width: width / 2 }), selectedBand)

  return (
    <Collapsible id="exposure-bands" className="band-inspector" open={!mobile || expanded} onOpenChange={setExpanded}>
      <div className="band-inspector-heading">
        <h3>
          {mobile && band ? (
            <CollapsibleTrigger className="band-inspector-toggle">
              {name}
              <ChevronDown aria-hidden="true" />
            </CollapsibleTrigger>
          ) : band ? (
            name
          ) : (
            "Bands"
          )}
        </h3>
        <div className="workspace-band-actions">
          <Button type="button" variant="ghost" disabled={disabled} onClick={onAdd}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            Add<span className="sr-only"> band</span>
          </Button>
          {band && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove band ${selectedBand + 1}`}
              title="Remove band"
              disabled={disabled || (setup.fill_mode && setup.bands.length <= 2)}
              onClick={() => onRemove(selectedBand)}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
      {setup.bands.length === 0 && (
        <Empty className="p-4">
          <EmptyDescription>No bands yet. Choose Add to start, or choose an arrangement in Presets.</EmptyDescription>
        </Empty>
      )}
      <div className="workspace-band-picker" role="group" aria-label="Select exposure band">
        {setup.bands.map((item, index) => (
          <button
            key={bandId(item)}
            type="button"
            aria-pressed={selectedBand === index}
            aria-label={`Select band ${index + 1}`}
            disabled={disabled}
            style={{ backgroundColor: item.color, color: contrastTextColor(item.color) }}
            onClick={() => {
              onSelect(index)
              setExpanded(true)
            }}
          >
            {index + 1}
          </button>
        ))}
      </div>
      {band && (
        <CollapsiblePanel keepMounted className="band-inspector-panel">
          {/* The key discards unfinished text when another band is selected. */}
          <FieldGroup key={bandId(band)} className="band-fields">
            <Field className="band-field">
              <FieldTitle>Color</FieldTitle>
              <ColorPicker
                hideLabel
                triggerRef={colorTriggerRef}
                label={`${name} color`}
                value={band.color}
                onChange={(color) => onEdit((current) => updateBand(current, selectedBand, { color }), selectedBand)}
                onEditStart={onEditStart}
                onEditEnd={onEditEnd}
              />
            </Field>
            {!lastFill && (
              <Field className="band-field">
                <FieldTitle>{setup.fill_mode ? "Next boundary" : "Position"}</FieldTitle>
                <div className="band-value">
                  <BandNumberInput
                    aria-label={
                      setup.fill_mode
                        ? `Next boundary after color ${selectedBand + 1}`
                        : `${name} position (${ire ? "IRE" : "stops"})`
                    }
                    step={increment}
                    min={ire ? 0 : undefined}
                    max={ire ? 100 : undefined}
                    value={band.stop}
                    onChange={move}
                  />
                  <span aria-hidden="true">{unit}</span>
                </div>
                <BandSlider
                  label={
                    setup.fill_mode
                      ? `Adjust next boundary ${selectedBand + 1} in ${unit}`
                      : `Adjust band ${selectedBand + 1} position in ${unit}`
                  }
                  value={band.stop}
                  min={scale.minimum}
                  max={scale.maximum}
                  step={increment}
                  onChange={move}
                  onEditStart={onEditStart}
                  onEditEnd={onEditEnd}
                />
              </Field>
            )}
            {setup.fill_mode ? (
              <Field className="band-field">
                <FieldTitle>Coverage</FieldTitle>
                <p className="band-coverage">{lastFill ? "Fills the rest" : "Until next boundary"}</p>
              </Field>
            ) : (
              <Field className="band-field">
                <FieldTitle>Width</FieldTitle>
                <div className="band-value">
                  <BandNumberInput
                    aria-label={`${name} total width (${ire ? "IRE" : "stops"})`}
                    min={0}
                    step={0.2}
                    value={band.width * 2}
                    onChange={resize}
                  />
                  <span aria-hidden="true">{unit}</span>
                </div>
                <BandSlider
                  label={`Adjust band ${selectedBand + 1} width in ${unit}`}
                  value={band.width * 2}
                  min={0.2}
                  max={Math.max(ire ? 40 : 4, band.width * 2)}
                  step={0.2}
                  onChange={resize}
                  onEditStart={onEditStart}
                  onEditEnd={onEditEnd}
                />
              </Field>
            )}
          </FieldGroup>
        </CollapsiblePanel>
      )}
      {status}
    </Collapsible>
  )
}

function BandSlider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  onEditStart,
  onEditEnd,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  onEditStart: () => void
  onEditEnd: () => void
}) {
  // One drag is one undo step, like dragging on the scale.
  function startDrag(event: PointerEvent) {
    if (event.button !== 0 || !event.isPrimary) return
    onEditStart()
    // The slider sets its last value in document listeners, so the window hears the release after it.
    // A cancelled touch pointer still moves the slider until its touch ends.
    const releases = ["pointerup", ...(event.pointerType === "touch" ? ["touchend", "touchcancel"] : ["pointercancel"])]
    const endDrag = () => {
      for (const type of releases) window.removeEventListener(type, endDrag)
      onEditEnd()
    }
    for (const type of releases) window.addEventListener(type, endDrag)
  }
  return (
    <div className="band-slider" onPointerDownCapture={startDrag}>
      <Slider
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={Math.max(min, Math.min(max, value))}
        onValueChange={(next) => onChange(Number((Array.isArray(next) ? next[0] : next).toFixed(6)))}
      />
    </div>
  )
}

/** Recovery and the exact selected interval, always next to the editor. */
export function BandStatusBar({
  setup,
  scale,
  selectedBand,
  canUndo,
  onUndo,
}: {
  setup: Setup
  scale: Scale
  selectedBand: number
  canUndo: boolean
  onUndo: () => void
}) {
  const band = setup.bands[selectedBand]
  const outside = band && !setup.fill_mode && (band.stop < scale.minimum || band.stop > scale.maximum)
  return (
    <div className="band-status" role="group" aria-label="Band edit status">
      <Button type="button" variant="ghost" disabled={!canUndo} onClick={onUndo}>
        <Undo2 data-icon="inline-start" aria-hidden="true" />
        Undo last band edit
      </Button>
      <output aria-live="polite">
        {band &&
          `Band ${selectedBand + 1} · ${formatBandRange(setup, selectedBand)}${outside ? " · outside visible range" : ""}`}
      </output>
    </div>
  )
}
