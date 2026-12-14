import { useId, useMemo, useRef, useState, type Ref } from "react"
import { Popover } from "@base-ui/react/popover"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ColorEditor, type ColorModel } from "./ColorEditor"
import { contrastTextColor, filterPalette, isHexColor, type PaletteColor } from "./editor"
import { tailwindPalette } from "./tailwindPalette"
import { useMobileWorkspace } from "./workspaceNavigation"

const fieldClass = "w-full min-w-0"

export function ColorPicker({
  label,
  value,
  palette = tailwindPalette,
  disabled = false,
  hideLabel = false,
  triggerRef,
  onChange,
  onEditStart,
  onEditEnd,
}: {
  label: string
  value: string
  palette?: PaletteColor[]
  disabled?: boolean
  hideLabel?: boolean
  triggerRef?: Ref<HTMLButtonElement>
  onChange: (value: string) => void
  /** Called when the picker opens and closes, so a whole picker session can be one undo step. */
  onEditStart?: () => void
  onEditEnd?: () => void
}) {
  const hexErrorId = useId()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [showPresets, setShowPresets] = useState(false)
  const mobilePicker = useMobileWorkspace()
  const [colorModel, setColorModel] = useState<ColorModel>(() =>
    window.matchMedia?.("(max-width: 959px)").matches ? "oklch" : "hsv",
  )
  const originalValue = useRef(value)
  const [hexDraft, setHexDraft] = useState(value)
  const hexValue = isHexColor(hexDraft) ? value : hexDraft
  const matches = useMemo(() => filterPalette(palette, search), [palette, search])
  const presetGroups = Object.entries(
    matches.reduce<Record<string, PaletteColor[]>>((groups, color) => {
      const family = color.name.replace(/-\d+$/, "")
      ;(groups[family] ??= []).push(color)
      return groups
    }, {}),
  )

  return (
    <fieldset className="grid min-w-0 gap-2" disabled={disabled}>
      <legend className={hideLabel ? "sr-only" : "text-sm font-medium"}>{label}</legend>
      <Popover.Root
        modal={mobilePicker}
        open={open}
        onOpenChange={(nextOpen, eventDetails) => {
          if (nextOpen) {
            originalValue.current = value
            onEditStart?.()
          } else {
            if (eventDetails.reason === "escape-key") onChange(originalValue.current)
            onEditEnd?.()
          }
          setOpen(nextOpen)
        }}
      >
        <div className={`flex min-w-0 items-center ${hideLabel ? "gap-1 sm:gap-2" : "gap-2"}`}>
          <Popover.Trigger
            ref={triggerRef}
            aria-label={`Open ${label} picker`}
            className={`flex ${hideLabel ? "size-7 sm:size-9" : "size-9"} shrink-0 items-center justify-center rounded-md border border-control outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50`}
            disabled={disabled}
          >
            <span
              aria-hidden="true"
              className="size-5 shrink-0 rounded border border-black/10"
              style={{ backgroundColor: isHexColor(value) ? value : "#000000" }}
            />
          </Popover.Trigger>
          <Input
            aria-label={`${label} hex value`}
            aria-describedby={isHexColor(hexValue) ? undefined : hexErrorId}
            title="Copy or paste a six-digit hex color, such as #2563eb"
            className={`${fieldClass} ${hideLabel ? "!px-1 sm:!px-2" : "!px-2"} min-w-0 font-mono text-xs`}
            value={hexValue}
            spellCheck={false}
            aria-invalid={!isHexColor(hexValue)}
            onChange={(event) => {
              const next = event.target.value
              setHexDraft(next)
              if (isHexColor(next)) onChange(next)
            }}
            onBlur={() => setHexDraft(value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault()
                event.stopPropagation()
                setHexDraft(value)
              }
            }}
          />
        </div>
        <span id={hexErrorId} role="status" className="empty:hidden text-xs text-destructive">
          {isHexColor(hexValue) ? "" : "Enter six hex digits, such as #2563eb. Leaving restores the last color."}
        </span>
        <Popover.Portal>
          <Popover.Positioner
            data-color-positioner
            align="start"
            className="z-50"
            side="bottom"
            collisionAvoidance={{ side: "flip", align: "shift", fallbackAxisSide: "none" }}
            sideOffset={8}
          >
            <Popover.Popup
              data-workbench-popup
              data-color-picker
              aria-label={`${label} picker`}
              className="grid max-h-[var(--available-height)] w-80 max-w-[calc(100vw-2rem)] gap-4 overflow-y-auto rounded-lg border bg-popover p-3 text-popover-foreground shadow-lg outline-none"
            >
              <div className="sticky top-0 z-10 grid gap-3 bg-popover pb-3">
                <div className="flex items-center justify-between gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => setShowPresets((shown) => !shown)}>
                    {showPresets ? "Custom color" : "Tailwind presets"}
                  </Button>
                  <Popover.Close render={<Button size="sm" variant="ghost" />}>Done</Popover.Close>
                </div>
                <div
                  className="flex min-h-16 items-center gap-3 rounded-lg border p-2"
                  role="group"
                  aria-label="Saved color preview"
                >
                  <span
                    role="img"
                    aria-label={`Saved sRGB color ${isHexColor(value) ? value : "invalid"}`}
                    className="size-12 shrink-0 rounded-md border"
                    style={{ backgroundColor: isHexColor(value) ? value : "transparent" }}
                  />
                  <div className="grid min-w-0 gap-1">
                    <span className="text-xs text-muted-foreground">Saved color · sRGB</span>
                    <output aria-label="Saved color hex" className="font-mono text-sm">
                      {isHexColor(value) ? value.toUpperCase() : "Invalid HEX"}
                    </output>
                  </div>
                </div>
              </div>
              <div className={showPresets ? "hidden" : "grid min-w-0 gap-3"}>
                <ColorEditor
                  color={value}
                  model={colorModel}
                  onModelChange={setColorModel}
                  onChange={onChange}
                  hexLabel={`${label} hex color`}
                />
              </div>
              {showPresets && (
                <div className="grid min-w-0 gap-3">
                  <Input
                    aria-label={`Search ${label} palette`}
                    className={fieldClass}
                    value={search}
                    placeholder="Search red-500 or #ef44"
                    onChange={(event) => setSearch(event.target.value)}
                  />
                  <div className="grid gap-3">
                    {presetGroups.length === 0 && <p className="text-xs text-muted-foreground">No matching colors.</p>}
                    {presetGroups.map(([family, colors]) => (
                      <div className="grid min-w-0 grid-cols-6 gap-1" key={family}>
                        <span className="col-span-6 text-xs text-muted-foreground">{family}</span>
                        {colors.map((color) => (
                          <button
                            aria-label={color.name}
                            aria-pressed={color.hex.toLowerCase() === value.toLowerCase()}
                            className={`h-8 rounded border border-black/10 text-[10px] outline-none focus-visible:ring-2 focus-visible:ring-ring ${color.hex.toLowerCase() === value.toLowerCase() ? "ring-2 ring-ring ring-offset-1" : ""}`}
                            key={color.name}
                            title={color.name}
                            type="button"
                            style={{ backgroundColor: color.hex, color: contrastTextColor(color.hex) }}
                            onClick={() => onChange(color.hex)}
                          >
                            {color.name.split("-").at(-1)}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </fieldset>
  )
}
