import { useCallback, useEffect, useReducer, useRef, useState } from "react"
import { Effect } from "effect"
import { RotateCcw } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldGroup, FieldLabel, FieldTitle } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { RadioGroupItem } from "@/components/ui/radio-group"
import { toast } from "@/components/ui/toast"
import { BandInspector, BandStatusBar } from "./BandInspector"
import { BandNumberInput } from "./BandNumberInput"
import type { SourceInterpretations } from "./CameraVerification"
import { ChoiceField } from "./ChoiceField"
import { ColorPicker } from "./ColorPicker"
import {
  applyExposurePreset,
  changeMode,
  createBand,
  removeBand,
  updateBand,
  updateFillBoundary,
  type BandPreset,
  type ExposurePreset,
  type Mode,
  type PaletteColor,
  type Setup,
} from "./editor"
import { CancelGeneration, ExportPanel } from "./ExportPanel"
import { ExposureGraph } from "./ExposureGraph"
import { ExposurePresets } from "./ExposurePresets"
import { ExposurePreview } from "./ExposurePreview"
import { HelpLink } from "./HelpLink"
import { ImportedLookSettings } from "./ImportedLookSettings"
import { KeyboardHelp } from "./KeyboardHelp"
import { browserInterpretations, browserProfiles, browserTargets } from "./lutEngine"
import { NewLut } from "./NewLut"
import { defaultFilenameTemplate, outputFilename } from "./outputFilename"
import { PaletteEditor, type PalettePreview } from "./PaletteEditor"
import { RadioChoice, RadioChoices } from "./RadioChoices"
import { ReferencePreview } from "./ReferencePreview"
import { SessionProblem, SessionStatusLine } from "./SessionFeedback"
import { LibraryProblem, LoadSetup, SaveSetup } from "./SetupLibrary"
import { createSetupReplacement, createSetupWorkspace, reduceSetupWorkspace } from "./setupReplacement"
import { SiteFooter } from "./SiteFooter"
import { useLutExport } from "./useLutExport"
import { useSetupLibrary } from "./useSetupLibrary"
import { useSetupPreview } from "./useSetupPreview"
import { useWorkspaceSession } from "./useWorkspaceSession"
import { WorkbenchPreview } from "./VideoPreview"
import { useMobileWorkspace } from "./workspaceNavigation"
import { createWorkspaceRuntime } from "./workspaceRuntime"
import { WorkspacePanel, WorkspaceShell } from "./WorkspaceShell"
import { WorkspaceSheet } from "./WorkspaceSheet"
import { WorkspaceDisclosure } from "./WorkspaceTask"

type Catalog = {
  profiles: string[]
  source_interpretations: SourceInterpretations
  targets: string[]
  palette: PaletteColor[]
}

declare global {
  interface Window {
    LUT_BUILDER_TOKEN: string
    LUT_BUILDER_SETUP: Setup
    LUT_BUILDER_CATALOG: Catalog
  }
}

const browserCatalog: Catalog = {
  profiles: browserProfiles,
  source_interpretations: {},
  targets: browserTargets,
  palette: [
    { name: "violet-800", hex: "#5b21b6" },
    { name: "blue-600", hex: "#2563eb" },
    { name: "sky-400", hex: "#38bdf8" },
    { name: "teal-400", hex: "#2dd4bf" },
    { name: "green-500", hex: "#22c55e" },
    { name: "lime-400", hex: "#a3e635" },
    { name: "yellow-400", hex: "#facc15" },
    { name: "orange-500", hex: "#f97316" },
    { name: "red-600", hex: "#dc2626" },
  ],
}

const browserSetup: Setup = {
  profile: "Sony S-Log3",
  target: "Rec.709",
  cube_size: 65,
  bands: [{ stop: 0, width: 0.3, color: "#22c55e" }],
  band_mode: "stops",
  fill_mode: false,
  low_signal_warning: false,
  low_signal_hex: "#5b21b6",
  high_signal_warning: false,
  high_signal_hex: "#dc2626",
  monochrome: true,
  legal_range: false,
  output: defaultFilenameTemplate,
}

const fieldClass = "w-full min-w-0"

const modes = ["stops", "ire", "fill"] as const satisfies readonly Mode[]
const bandModes: Record<Mode, { title: string; description: string }> = {
  stops: { title: "Stops", description: "Mark exposure" },
  ire: { title: "IRE", description: "Camera log level" },
  fill: { title: "Fill", description: "Color every zone" },
}

export function App() {
  const [runtime] = useState(() => createWorkspaceRuntime(window.LUT_BUILDER_TOKEN))
  const { browserOnly } = runtime
  const catalog = window.LUT_BUILDER_CATALOG ?? browserCatalog
  const [
    {
      setup,
      selection: selectedBand,
      undo,
      revision,
      previousSetup,
      isLoadingSetup,
      loadStatus,
      palettePreview,
      bandStatus,
    },
    dispatch,
  ] = useReducer(reduceSetupWorkspace, undefined, () => createSetupWorkspace(window.LUT_BUILDER_SETUP ?? browserSetup))
  const [setupReplacement] = useState(() => createSetupReplacement(runtime.normalize, dispatch))
  const setupLoads = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    setupLoads.current = controller
    return () => controller.abort()
  }, [])
  const { preview, problem } = useSetupPreview(runtime, setup)
  const lutExport = useLutExport(runtime, setup)
  const { isGenerating } = lutExport
  const setBandStatus = (value: string) => dispatch({ type: "band-status", value })
  const library = useSetupLibrary(setup, (value) => dispatch({ type: "load-status", value }))
  const [startingLut, setStartingLut] = useState(false)
  const [returningToEditor, setReturningToEditor] = useState(false)
  const [newLutError, setNewLutError] = useState("")
  const [workspaceId, setWorkspaceId] = useState(0)
  const newLutTrigger = useRef<HTMLElement | null>(null)
  const readSession = useCallback((restored: Setup | null) => {
    if (restored) {
      dispatch({ type: "load-start", request: -1 })
      dispatch({
        type: "load-commit",
        request: -1,
        setup: restored,
        message: "Last session restored. Reselect any camera media to verify; media files are not stored.",
      })
    } else if (!window.LUT_BUILDER_SETUP) setStartingLut(true)
  }, [])
  const session = useWorkspaceSession({ setup, paused: isLoadingSetup || startingLut, onRead: readSession })
  const [stopIncrement, setStopIncrement] = useState<1 | 0.5 | 0.25>(0.25)
  const [graphRange, setGraphRange] = useState(7)
  const [paletteRevision, setPaletteRevision] = useState(0)
  const [removingBandIndex, setRemovingBandIndex] = useState<number | null>(null)
  const colorTrigger = useRef<HTMLButtonElement>(null)
  const setPalettePreview = useCallback(
    (value: PalettePreview | null) => dispatch({ type: "palette-preview", value }),
    [],
  )
  const applyPalette = useCallback((next: Setup) => dispatch({ type: "edit", edit: () => next }), [])
  const mobile = useMobileWorkspace()
  const mode: Mode = setup.fill_mode ? "fill" : setup.band_mode
  const graphMinimum = setup.band_mode === "ire" ? 0 : -graphRange
  const graphMaximum = setup.band_mode === "ire" ? 100 : graphRange
  const graphPreview = {
    minimum: graphMinimum,
    maximum: graphMaximum,
    unit: setup.band_mode === "ire" ? "IRE" : "stops",
  }
  const movementIncrement = mode === "ire" ? 1 : stopIncrement
  const selectBand = (index: number) => {
    dispatch({ type: "select", selection: index })
    if (index !== selectedBand) setRemovingBandIndex(null)
  }

  function patchSetup(changes: Partial<Setup>) {
    dispatch({ type: "patch", changes })
  }

  function editSetup(edit: (current: Setup) => Setup, selection?: number) {
    dispatch({ type: "edit", edit, selection })
  }

  function undoEdit() {
    if (!undo || isGenerating || isLoadingSetup) return
    dispatch({ type: "undo" })
    setRemovingBandIndex(null)
    setBandStatus("Last band edit restored.")
  }

  function addBand() {
    const band = createBand(setup.bands, mode === "ire" ? "ire" : "stops", catalog.palette)
    if (band) {
      dispatch({ type: "add", band })
      setBandStatus("")
    } else setBandStatus("No non-overlapping band position is available.")
  }

  function loadSetup(load: Effect.Effect<boolean>) {
    void Effect.runPromise(load, { signal: setupLoads.current?.signal }).catch(() => undefined)
  }

  function applySelectedExposurePreset(preset: ExposurePreset, arrangement?: BandPreset) {
    setPalettePreview(null)
    setPaletteRevision((value) => value + 1)
    setRemovingBandIndex(null)
    editSetup((current) => applyExposurePreset(current, catalog.palette, preset, arrangement), 0)
    setBandStatus("")
    // One id, so applying presets in a row updates the message instead of stacking copies.
    toast.success("Preset applied", {
      id: "preset-applied",
      description: "Adjust or undo it in Edit.",
      duration: 3500,
    })
  }

  const locked = isGenerating || isLoadingSetup || !session.ready
  const beginEdit = () => dispatch({ type: "begin" })
  const endEdit = () => dispatch({ type: "end" })
  const statusBar = (
    <BandStatusBar
      setup={setup}
      scale={graphPreview}
      selectedBand={selectedBand}
      canUndo={Boolean(undo) && !locked}
      onUndo={undoEdit}
    />
  )
  const newLut = startingLut ? (
    <NewLut
      returning={returningToEditor}
      setup={setup}
      profiles={catalog.profiles}
      targets={catalog.targets}
      palette={catalog.palette}
      busy={isLoadingSetup}
      error={newLutError}
      onCancel={() => {
        setStartingLut(false)
        setNewLutError("")
        requestAnimationFrame(() => newLutTrigger.current?.focus())
      }}
      onCreate={(next) => {
        setNewLutError("")
        void Effect.runPromise(setupReplacement.preset({ name: "New LUT", setup: next }), {
          signal: setupLoads.current?.signal,
        })
          .then((loaded) => {
            if (loaded) {
              setWorkspaceId((value) => value + 1)
              setStartingLut(false)
            } else setNewLutError("Could not create this LUT.")
          })
          .catch(() => setNewLutError("LUT setup was interrupted."))
      }}
    />
  ) : null

  return (
    <>
      {newLut}
      <div hidden={startingLut}>
        <WorkspaceShell
          key={workspaceId}
          setup={setup}
          onNew={() => {
            newLutTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
            setReturningToEditor(true)
            setStartingLut(true)
          }}
          busy={locked}
          status={statusBar}
          stageTools={
            <>
              <div>
                <h2 id="exposure-bands-title">Exposure bands</h2>
                <p>{bandModes[mode].description}</p>
              </div>
              <RadioChoices
                name="band-mode"
                value={mode}
                disabled={locked}
                onChange={(value) => editSetup((current) => changeMode(current, value, catalog.palette))}
                className="workspace-mode"
                aria-label="Band mode"
              >
                {modes.map((value) => (
                  <label key={value}>
                    <RadioGroupItem value={value} />
                    {bandModes[value].title}
                    <span className="sr-only"> {bandModes[value].description}</span>
                  </label>
                ))}
              </RadioChoices>
            </>
          }
          illustration={(showing) => (
            <section id="photo-result" className="flex min-w-0 flex-col gap-4">
              <h3 className="text-base font-semibold">Photo preview</h3>
              <p className="text-sm text-muted-foreground">
                Try a sample scene or your own photo. This illustrates the look; it does not measure camera exposure.
              </p>
              <ReferencePreview
                setup={palettePreview?.valid ? palettePreview.setup : setup}
                draft={Boolean(palettePreview?.valid)}
                active={showing && !startingLut}
              />
            </section>
          )}
          shortcuts={!startingLut && <KeyboardHelp canUndo={Boolean(undo)} onUndo={undoEdit} />}
          stage={(openBands) => (
            <>
              <fieldset disabled={locked} className="workspace-graph">
                <ExposureGraph
                  setup={setup}
                  preview={graphPreview}
                  increment={movementIncrement}
                  selectedBand={selectedBand}
                  onSelect={(index) => {
                    selectBand(index)
                    openBands()
                  }}
                  onFocusSelect={selectBand}
                  onRemove={setRemovingBandIndex}
                  onEditColor={(index) => {
                    selectBand(index)
                    openBands()
                    requestAnimationFrame(() => colorTrigger.current?.click())
                  }}
                  onEditStart={beginEdit}
                  onEditEnd={endEdit}
                  onChange={(index, stop) =>
                    editSetup(
                      (current) =>
                        setup.fill_mode
                          ? updateFillBoundary(current, index, stop)
                          : updateBand(current, index, { stop }),
                      index,
                    )
                  }
                  onWidthChange={(index, width) => editSetup((current) => updateBand(current, index, { width }), index)}
                />
              </fieldset>
              <ExposurePreview
                setup={setup}
                preview={palettePreview}
                minimum={graphMinimum}
                maximum={graphMaximum}
                unit={graphPreview.unit}
              />
            </>
          )}
          feedback={
            <>
              <LibraryProblem library={library} />
              <SessionProblem session={session} />
            </>
          }
        >
          <WorkspacePanel value="files">
            <SessionStatusLine status={session.status} />
            <LoadSetup
              library={library}
              loadStatus={loadStatus}
              isLoading={isLoadingSetup}
              canRestore={Boolean(previousSetup)}
              onLoad={(preset) => loadSetup(setupReplacement.preset(preset))}
              onImport={(file) => loadSetup(setupReplacement.file(file))}
              onRestore={setupReplacement.restore}
            />
          </WorkspacePanel>
          <WorkspacePanel value="configuration">
            <div id="configuration" className="workspace-settings-core scroll-mt-6">
              <Card className="workspace-settings-section">
                <CardHeader>
                  <CardTitle>
                    <h3>Camera and display</h3>
                  </CardTitle>
                  <CardDescription>Match your recording and monitor.</CardDescription>
                </CardHeader>
                <CardContent>
                  <FieldGroup className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor="camera-recording">Camera recording</FieldLabel>
                      <NativeSelect
                        id="camera-recording"
                        className={fieldClass}
                        value={setup.profile}
                        disabled={Boolean(setup.imported_lut)}
                        onChange={(e) => patchSetup({ profile: e.target.value })}
                      >
                        {catalog.profiles.map((profile) => (
                          <option key={profile} value={profile}>
                            {profile} · {browserInterpretations[profile]?.gamut ?? "Profile gamut"}
                          </option>
                        ))}
                      </NativeSelect>
                    </Field>
                    <ChoiceField
                      label="Target display"
                      value={setup.target}
                      disabled={Boolean(setup.imported_lut)}
                      onChange={(target) => patchSetup({ target })}
                      options={catalog.targets.map((value) => ({ value, label: value }))}
                    />
                  </FieldGroup>
                </CardContent>
              </Card>
              <Card className="workspace-settings-section" role="region" aria-label="Output settings">
                <CardHeader>
                  <CardTitle>
                    <h3>LUT output</h3>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <FieldGroup className="grid gap-4 sm:grid-cols-2">
                    <Field>
                      <ChoiceField
                        label="Cube size"
                        value={String(setup.cube_size)}
                        onChange={(value) => patchSetup({ cube_size: Number(value) })}
                        options={[17, 33, 65].map((size) => ({ value: String(size), label: `${size}³` }))}
                      />
                      <p className="text-xs text-muted-foreground">
                        Larger is more precise, but makes a bigger file that some devices cannot load.
                      </p>
                    </Field>
                    <div className="grid content-start gap-2">
                      <label className="flex items-center gap-2 text-sm font-medium">
                        <Checkbox
                          checked={setup.monochrome}
                          disabled={setup.fill_mode || Boolean(setup.imported_lut)}
                          onCheckedChange={(checked) => patchSetup({ monochrome: checked === true })}
                        />
                        Monochrome base
                      </label>
                      <p className="text-xs text-muted-foreground">
                        {setup.imported_lut
                          ? "Off, because the imported look sets the image color."
                          : setup.fill_mode
                            ? "Not used in Fill mode, where every exposure has a color."
                            : "Shows the image outside your bands in gray."}
                      </p>
                    </div>
                    <RadioChoices
                      value={setup.legal_range ? "legal" : "full"}
                      onChange={(value) => patchSetup({ legal_range: value === "legal" })}
                      className="grid gap-3 sm:col-span-2"
                    >
                      <legend className="mb-2 text-sm font-medium">LUT output range</legend>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {([false, true] as const).map((legal) => (
                          <RadioChoice
                            key={String(legal)}
                            value={legal ? "legal" : "full"}
                            disabled={Boolean(setup.imported_lut)}
                            className={`items-start gap-3 rounded-lg p-3 has-checked:bg-transparent ${setup.legal_range === legal ? "border-foreground bg-muted has-checked:bg-muted" : ""}`}
                          >
                            <span className="grid gap-1">
                              <span className="text-sm font-medium">{legal ? "Video / Legal" : "Full / Data"}</span>
                              <span className="text-xs text-muted-foreground">
                                {legal
                                  ? "Packs output into 64–940 (10-bit). Use only when your LUT destination requires it."
                                  : "Uses the full 0–1 output range. Tool default; keep unless your LUT destination requires video levels."}
                              </span>
                            </span>
                          </RadioChoice>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Match the device applying the LUT. Camera HDMI and monitor input levels are separate.{" "}
                        <HelpLink
                          className="underline"
                          href={`${import.meta.env.BASE_URL}docs/controls/#choosing-output-range`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Output range help
                        </HelpLink>
                      </p>
                    </RadioChoices>
                    <div className="grid max-w-2xl gap-2 text-sm sm:col-span-2">
                      <label className="grid gap-1 font-medium">
                        Output filename template
                        <Input
                          aria-label="Output filename template"
                          className={fieldClass}
                          value={setup.output}
                          onChange={(e) => patchSetup({ output: e.target.value })}
                        />
                      </label>
                      <p className="text-xs text-muted-foreground">
                        Use %inputgamma%, %targetgamma%, and %id%, or type a fixed name. The ID changes with your setup.
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="justify-self-start"
                        onClick={() => patchSetup({ output: defaultFilenameTemplate })}
                      >
                        <RotateCcw data-icon="inline-start" aria-hidden="true" />
                        Use automatic filename
                      </Button>
                    </div>
                  </FieldGroup>
                </CardContent>
              </Card>
            </div>
            <section
              className="workspace-import-settings workspace-settings-section"
              aria-label="Imported creative LUT settings"
            >
              <h3 className="text-base font-semibold">Imported creative LUT</h3>
              <ImportedLookSettings setup={setup} onChange={patchSetup} />
            </section>
          </WorkspacePanel>
          <WorkspacePanel value="presets">
            <div className="workspace-preset-panel">
              <ExposurePresets setup={setup} palette={catalog.palette} onApply={applySelectedExposurePreset} />
            </div>
          </WorkspacePanel>
          <WorkspacePanel value="bands">
            <BandInspector
              setup={setup}
              scale={graphPreview}
              selectedBand={selectedBand}
              increment={movementIncrement}
              disabled={locked}
              colorTriggerRef={colorTrigger}
              onSelect={selectBand}
              onEdit={editSetup}
              onEditStart={beginEdit}
              onEditEnd={endEdit}
              onAdd={addBand}
              onRemove={setRemovingBandIndex}
              status={
                <>
                  <p role="status" className="empty:hidden text-sm">
                    {bandStatus}
                  </p>
                  {preview?.warnings.map((warning) => (
                    <p className="text-sm text-warning-foreground" key={warning}>
                      {warning}
                    </p>
                  ))}
                  {problem && (
                    <Alert variant={problem.kind === "invalid" ? "destructive" : "warning"}>
                      <AlertDescription>
                        {problem.kind === "invalid" ? problem.message : `Preview unavailable: ${problem.message}`}
                      </AlertDescription>
                    </Alert>
                  )}
                  {mobile && statusBar}
                </>
              }
            />
            {mode === "ire" && (
              <p className="band-mode-note">
                {setup.ire_basis === "camera"
                  ? `${setup.profile} · camera-log input · full-code-range scale`
                  : "Legacy setup · target-display IRE"}
                {setup.ire_basis !== "camera" && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => editSetup((current) => changeMode(current, "ire", catalog.palette))}
                  >
                    Switch to camera-log IRE
                  </Button>
                )}
              </p>
            )}
            {(!setup.fill_mode || setup.band_mode === "stops") && (
              <section className="band-options" aria-label="Adjust bands and graph">
                {!setup.fill_mode && (
                  <Field className="band-field">
                    <FieldTitle>All band widths</FieldTitle>
                    <div className="band-value">
                      <BandNumberInput
                        aria-label={`All band widths (${mode === "ire" ? "IRE" : "stops"})`}
                        disabled={setup.bands.length === 0}
                        min={0}
                        placeholder="Mixed"
                        step={0.2}
                        value={
                          setup.bands.length && setup.bands.every((band) => band.width === setup.bands[0].width)
                            ? setup.bands[0].width * 2
                            : ""
                        }
                        onChange={(width) =>
                          editSetup((current) =>
                            current.bands.reduce(
                              (result, _, index) => updateBand(result, index, { width: width / 2 }),
                              current,
                            ),
                          )
                        }
                      />
                      <span aria-hidden="true">{graphPreview.unit}</span>
                    </div>
                  </Field>
                )}
                {setup.band_mode === "stops" && (
                  <>
                    <div className="grid gap-2">
                      <ChoiceField
                        label="Movement increment"
                        value={String(stopIncrement)}
                        onChange={(value) => setStopIncrement(Number(value) as 1 | 0.5 | 0.25)}
                        options={[
                          { value: "1", label: "1 stop" },
                          { value: "0.5", label: "½ stop" },
                          { value: "0.25", label: "¼ stop" },
                        ]}
                      />
                      <p className="text-xs text-muted-foreground">
                        The step for dragging, the position slider and arrow keys. Typed values stay exact.
                      </p>
                    </div>
                    <WorkspaceDisclosure title={`Graph view · ±${graphRange} stops`}>
                      <label className="grid gap-2 text-sm">
                        Visible range (± stops)
                        <BandNumberInput
                          aria-label="Visible range (± stops)"
                          className={fieldClass}
                          value={graphRange}
                          min={1}
                          max={20}
                          step={1}
                          onChange={(value) => setGraphRange(Math.round(value))}
                        />
                        <span className="text-xs text-muted-foreground">
                          1–20 stops. Zooms the graph; your bands stay unchanged.
                        </span>
                      </label>
                    </WorkspaceDisclosure>
                  </>
                )}
              </section>
            )}
          </WorkspacePanel>
          <WorkspacePanel value="palette">
            <PaletteEditor
              key={`${revision}:${paletteRevision}`}
              setup={setup}
              palette={catalog.palette}
              onApply={applyPalette}
              onPreview={setPalettePreview}
            />
          </WorkspacePanel>
          <WorkspacePanel value="configuration">
            <Card className="workspace-settings-section" role="region" aria-label="Recorded-signal limit warnings">
              <CardHeader>
                <CardTitle>
                  <h3>Recorded-signal limit warnings</h3>
                </CardTitle>
                <CardDescription className="max-w-3xl">
                  Flag recorded RGB values near this profile&apos;s limits. Indicators override exposure colors; they do
                  not prove sensor clipping.{" "}
                  <HelpLink
                    className="underline"
                    href={`${import.meta.env.BASE_URL}docs/signal-limits/`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Signal limit help
                  </HelpLink>
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-5">
                <div className="grid gap-3">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <Checkbox
                      checked={setup.low_signal_warning}
                      onCheckedChange={(checked) => patchSetup({ low_signal_warning: checked === true })}
                    />
                    Low recorded-signal warning
                  </label>
                  <ColorPicker
                    label="Low-limit indicator color"
                    value={setup.low_signal_hex}
                    disabled={!setup.low_signal_warning}
                    onChange={(low_signal_hex) => patchSetup({ low_signal_hex })}
                  />
                </div>
                <div className="grid gap-3">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <Checkbox
                      checked={setup.high_signal_warning}
                      onCheckedChange={(checked) => patchSetup({ high_signal_warning: checked === true })}
                    />
                    High recorded-signal warning
                  </label>
                  <ColorPicker
                    label="High-limit indicator color"
                    value={setup.high_signal_hex}
                    disabled={!setup.high_signal_warning}
                    onChange={(high_signal_hex) => patchSetup({ high_signal_hex })}
                  />
                </div>
              </CardContent>
            </Card>
          </WorkspacePanel>
          <WorkspacePanel value="media">
            <section className="flex min-w-0 flex-col gap-4">
              <h3 className="text-base font-semibold">Camera verification</h3>
              <p className="text-sm text-muted-foreground">
                Use camera footage with known recording settings to verify the actual LUT.{" "}
                <HelpLink
                  className="underline"
                  href={`${import.meta.env.BASE_URL}docs/verification/`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Preview and source interpretation help
                </HelpLink>
              </p>
              <WorkbenchPreview
                preview={preview}
                setup={{ ...setup, output: outputFilename(setup) }}
                catalog={catalog}
                browserOnly={browserOnly}
              />
            </section>
          </WorkspacePanel>
          <WorkspacePanel value="files">
            <SaveSetup library={library} />
          </WorkspacePanel>
          <WorkspacePanel value="export">
            <ExportPanel
              setup={setup}
              lutExport={lutExport}
              problem={problem}
              hasPaletteDraft={Boolean(palettePreview)}
              minimum={graphMinimum}
              maximum={graphMaximum}
              onCameraSettings={() => patchSetup({ profile: "Panasonic V-Log", cube_size: 33, legal_range: false })}
            />
          </WorkspacePanel>
          <CancelGeneration lutExport={lutExport} />
        </WorkspaceShell>
        <WorkspaceSheet
          open={removingBandIndex !== null}
          title={`Remove band ${(removingBandIndex ?? 0) + 1}?`}
          onClose={() => setRemovingBandIndex(null)}
        >
          <p className="text-sm text-muted-foreground">
            Remove this band and its color from the LUT? Undo last band edit can restore it.
          </p>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRemovingBandIndex(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              aria-label={`Confirm remove band ${(removingBandIndex ?? 0) + 1}`}
              onClick={() => {
                if (removingBandIndex === null) return
                editSetup((current) => removeBand(current, removingBandIndex))
                setBandStatus(`Removed band ${removingBandIndex + 1}. Undo last band edit restores it.`)
                setRemovingBandIndex(null)
              }}
            >
              Remove band
            </Button>
          </div>
        </WorkspaceSheet>
      </div>
      <SiteFooter />
    </>
  )
}

export default App
