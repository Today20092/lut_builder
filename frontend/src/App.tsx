import { Radio } from "@/components/ui/radio-group"
import { RadioChoice, RadioChoices } from "./RadioChoices"
import { PreviewDialog } from "./PreviewDialog"
import { NumberField, NumberFieldGroup, NumberFieldInput } from "@/components/ui/number-field"
import { Slider } from "@/components/ui/slider"
import { Checkbox } from "@/components/ui/checkbox"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { InlineDisclosure } from "./WorkspaceTask"
import { HelpLink } from "./HelpLink"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { ChoiceField } from "./ChoiceField"
import {
  ImagePlus,
  VideoIcon,
  ImageIcon,
  X,
  Check,
  ChevronLeft,
  ChevronRight,
  Expand,
  Download,
  RefreshCw,
  History,
  FolderOpen,
  Upload,
  RotateCcw,
  Trash2,
  Save,
} from "lucide-react"
import { useCallback, useEffect, useReducer, useRef, useState } from "react"
import { Effect, Result } from "effect"

import { Button } from "@/components/ui/button"
import { PaletteEditor, type PalettePreview } from "./PaletteEditor"
import { BandStrip, ExposurePreview } from "./ExposurePreview"
import { ReferencePreview } from "./ReferencePreview"
import { KeyboardHelp } from "./KeyboardHelp"
import { isTypingTarget } from "./keyboard"
import { BandInspector, BandStatusBar } from "./BandInspector"
import { BandNumberInput } from "./BandNumberInput"
import { formatBandRange } from "./bandScale"
import { ColorPicker } from "./ColorPicker"
import { ExposureGraph } from "./ExposureGraph"
import { overlayForExposure } from "./demonstration"
import { usePreviewMedia } from "./previewMedia"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { Field, FieldGroup, FieldLabel, FieldTitle } from "@/components/ui/field"
import { ContextHelp } from "./ContextHelp"
import referenceImage from "@/assets/lut-preview-reference.jpg"
import { CameraVerification, type SourceInterpretations } from "@/CameraVerification"
import { BrowserVerification } from "./BrowserVerification"
import { browserInterpretations, browserProfiles, browserTargets } from "@/lutEngine"
import { defaultFilenameTemplate, outputFilename } from "./outputFilename"
import {
  deleteSetupPreset,
  readSetupPresets,
  saveSetupPreset,
  readWorkspaceSession,
  writeWorkspaceSession,
  workspaceSessionBackup,
  setupPresetsBackup,
  type SetupPreset,
} from "@/setupPresets"
import { WorkspaceShell, WorkspacePanel } from "./WorkspaceShell"
import { WorkspaceSheet } from "./WorkspaceSheet"
import { SiteFooter } from "./SiteFooter"
import { WorkspaceDisclosure } from "./WorkspaceTask"
import { ImportedLookSettings } from "./ImportedLookSettings"
import { ExposurePresets } from "./ExposurePresets"
import { NewLut } from "./NewLut"
import { ExportHandoff } from "./ExportHandoff"
import { destinationFilename, exportCompatibility, type ExportDestination } from "./exportDestination"
import { useMobileWorkspace } from "./workspaceNavigation"
import { createWorkspaceRuntime, type Preview } from "./workspaceRuntime"
import { createSetupReplacement, createSetupWorkspace, reduceSetupWorkspace } from "./setupReplacement"
import {
  applyExposurePreset,
  changeMode,
  createBand,
  exportSetup,
  removeBand,
  updateBand,
  updateFillBoundary,
  type BandPreset,
  type ExposurePreset,
  type Mode,
  type PaletteColor,
  type Setup,
} from "@/editor"

type Catalog = {
  profiles: string[]
  source_interpretations: SourceInterpretations
  targets: string[]
  palette: PaletteColor[]
}

function srgbToLinear(value: number) {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

export function LutImagePreview({
  preview,
  camera,
}: {
  preview: Preview | null
  camera?: { setup: Setup; interpretations: SourceInterpretations }
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const expandRef = useRef<HTMLButtonElement>(null)
  const [comparison, setComparison] = useState("Split view")
  const [expanded, setExpanded] = useState(false)
  const [opacity, setOpacity] = useState(100)
  const videoInput = useRef<HTMLInputElement>(null)
  const {
    imageUrl,
    imageName,
    imageError,
    video,
    videoBusy,
    videoTime,
    frameRevision,
    chooseVideo,
    selectVideoFrame,
    chooseImage,
    reference,
    setVideoTime,
    displayError,
  } = usePreviewMedia(referenceImage)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext("2d", { willReadFrequently: true })
    if (!canvas || !context) return

    const draw = (image: HTMLImageElement) => {
      context.clearRect(0, 0, canvas.width, canvas.height)
      const scale = Math.min(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight)
      const width = image.naturalWidth * scale
      const height = image.naturalHeight * scale
      context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height)

      if (comparison === "Original" || !preview?.overlays.length) return
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
      // ponytail: 960px illustration scans bands per pixel; use a worker if editing lags.
      for (let offset = 0; offset < pixels.data.length; offset += 4) {
        if (
          pixels.data[offset + 3] === 0 ||
          (comparison === "Split view" && (offset / 4) % canvas.width < canvas.width / 2)
        )
          continue
        const red = pixels.data[offset] / 255
        const green = pixels.data[offset + 1] / 255
        const blue = pixels.data[offset + 2] / 255
        const encodedLuminance = red * 0.2126 + green * 0.7152 + blue * 0.0722
        const linearLuminance = srgbToLinear(red) * 0.2126 + srgbToLinear(green) * 0.7152 + srgbToLinear(blue) * 0.0722
        const exposure =
          preview.setup.band_mode === "ire" ? encodedLuminance * 100 : Math.log2(Math.max(linearLuminance, 1e-6) / 0.18)
        const overlay = overlayForExposure(preview.setup, exposure)
        if (!overlay && preview.setup.monochrome) {
          const grey = Math.round(encodedLuminance * 255)
          for (let channel = 0; channel < 3; channel += 1) {
            pixels.data[offset + channel] = pixels.data[offset + channel] * (1 - opacity / 100) + (grey * opacity) / 100
          }
        }
        if (overlay) {
          const alpha = opacity / 100
          pixels.data[offset] = pixels.data[offset] * (1 - alpha) + Number.parseInt(overlay.slice(1, 3), 16) * alpha
          pixels.data[offset + 1] =
            pixels.data[offset + 1] * (1 - alpha) + Number.parseInt(overlay.slice(3, 5), 16) * alpha
          pixels.data[offset + 2] =
            pixels.data[offset + 2] * (1 - alpha) + Number.parseInt(overlay.slice(5, 7), 16) * alpha
        }
      }
      context.putImageData(pixels, 0, 0)
    }

    const image = new Image()
    image.onload = () => draw(image)
    image.onerror = () => displayError("This image could not be displayed. Choose another still image.")
    image.src = imageUrl
    return () => {
      image.onload = null
      image.onerror = null
    }
  }, [imageUrl, comparison, opacity, preview, expanded, displayError])

  const content = (
    <div className="grid min-w-0 gap-3">
      {!camera && (
        <>
          <canvas
            ref={canvasRef}
            className="aspect-video w-full rounded-md bg-black"
            height="540"
            width="960"
            aria-label={`Demonstration image: ${comparison}`}
          />
          <RadioChoices value={comparison} onChange={setComparison} className="flex-row flex-wrap">
            <legend className="mb-2 w-full text-sm font-medium">Compare demonstration</legend>
            {["Original", "Split view", "Band colors"].map((choice) => (
              <RadioChoice key={choice} value={choice} className="relative">
                {choice}
              </RadioChoice>
            ))}
          </RadioChoices>
          {comparison === "Split view" && (
            <p className="text-xs text-muted-foreground">Original on the left. Band colors on the right.</p>
          )}
          <label className="grid gap-2 text-sm font-medium">
            Viewing opacity · {opacity}%
            <Slider
              aria-label="Viewing opacity"
              min={0}
              max={100}
              value={opacity}
              onValueChange={(value) => setOpacity(value as number)}
            />
          </label>
          <p className="text-xs text-muted-foreground">Opacity changes this view only, never the exported LUT.</p>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {!camera && (
          <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
            <ImagePlus data-icon="inline-start" aria-hidden="true" />
            Choose image
          </Button>
        )}
        <Button type="button" variant="outline" onClick={() => videoInput.current?.click()}>
          <VideoIcon data-icon="inline-start" aria-hidden="true" />
          Choose video
        </Button>
        {!camera && imageUrl !== referenceImage && (
          <Button type="button" variant="ghost" onClick={() => reference()}>
            <ImageIcon data-icon="inline-start" aria-hidden="true" />
            Reference photo
          </Button>
        )}
        <input
          ref={inputRef}
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose demonstration still image"
          type="file"
          accept="image/*"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void chooseImage(file)
            event.target.value = ""
          }}
        />
        <input
          ref={videoInput}
          className="sr-only"
          tabIndex={-1}
          aria-label={camera ? "Choose local camera video" : "Choose local demonstration video"}
          type="file"
          accept=".mp4,.mov,.mkv"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void chooseVideo(file)
            event.target.value = ""
          }}
        />
      </div>
      <p className="break-all text-xs text-muted-foreground" role="status">
        {camera && !video ? "No camera video selected." : imageName} ·{" "}
        {camera || video
          ? "Video stays on this computer in temporary server storage."
          : "Still images stay in this browser session. Maximum 25 MB."}
      </p>
      <p className="text-xs text-muted-foreground">
        Video: MP4/MOV/MKV, H.264, HEVC, ProRes 422 or FFV1. Progressive, square pixels, no rotation. Up to 256 MB, 1920
        × 1080, 120 seconds and 10,000 frames. Processing limit: 60 seconds per stage. One video per app launch; expires
        after 15 idle minutes.
      </p>
      <p role="status" className="empty:hidden text-sm">
        {videoBusy}
      </p>
      {videoBusy && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => reference("Video cancelled and temporary data released.")}
          >
            <X data-icon="inline-start" aria-hidden="true" />
            Cancel video
          </Button>
        </div>
      )}
      {video && (
        <div className="grid gap-3 rounded-md border p-3">
          <label className="grid gap-2 text-sm">
            Requested relative time in seconds
            <NumberField
              min={0}
              step={0.001}
              value={videoTime === "" ? null : Number(videoTime)}
              onValueChange={(value) => setVideoTime(value === null ? "" : String(value))}
              disabled={!!videoBusy}
            >
              <NumberFieldGroup>
                <NumberFieldInput className={fieldClass} />
              </NumberFieldGroup>
            </NumberField>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={!!videoBusy || !videoTime.trim()}
              onClick={() => void selectVideoFrame({ time: videoTime })}
            >
              <Check data-icon="inline-start" aria-hidden="true" />
              Select frame
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!!videoBusy || video.frame.index === 0}
              onClick={() => void selectVideoFrame({ index: video.frame.index - 1 })}
            >
              <ChevronLeft data-icon="inline-start" aria-hidden="true" />
              Previous frame
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!!videoBusy || video.frame.index + 1 === video.frame.count}
              onClick={() => void selectVideoFrame({ index: video.frame.index + 1 })}
            >
              <ChevronRight data-icon="inline-start" aria-hidden="true" />
              Next frame
            </Button>
            <Button type="button" variant="ghost" onClick={() => reference()}>
              <X data-icon="inline-start" aria-hidden="true" />
              Release video
            </Button>
          </div>
          <p role="status" className="text-sm">
            Selected {video.frame.seconds.toFixed(6)} s · exact {video.frame.relative_time} s · frame{" "}
            {video.frame.index + 1} of {video.frame.count}. PTS {video.frame.pts}, time base {video.frame.time_base};
            first PTS {video.frame.first_pts}.
          </p>
          <p className="text-xs text-muted-foreground">
            First decoded presentation frame at or after the request. Previous/Next follows decoded frames, including
            variable frame rate.
          </p>
          <InlineDisclosure triggerClassName="text-sm" title={"Reported by file"}>
            <dl className="mt-2 grid gap-2 text-xs">
              {[
                "codec_name",
                "profile",
                "width",
                "height",
                "pix_fmt",
                "color_range",
                "color_space",
                "color_transfer",
                "color_primaries",
                "chroma_location",
                "sample_aspect_ratio",
                "field_order",
                "tags",
                "side_data_list",
              ].map((key) => (
                <div key={key} className="break-all">
                  <dt className="font-medium">{key.replaceAll("_", " ")}</dt>
                  <dd>
                    Stream: {JSON.stringify(video.facts.stream[key] ?? "unknown")} · Frame:{" "}
                    {JSON.stringify(video.facts.frame[key] ?? "unknown")}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-xs">
              Decoded component depth: {video.source.precision_bits} bits. Camera profile suggestions: none. Missing
              metadata stays unknown; codec and matrix do not identify camera gamma or gamut.
            </p>
          </InlineDisclosure>
          {!camera && (
            <InlineDisclosure triggerClassName="text-sm" title={"Demonstration decoding assumptions"}>
              <p className="mt-2 text-xs">
                Unconfirmed matrix {video.provenance.matrix}, range {video.provenance.range}, chroma location{" "}
                {video.provenance.chroma_location}. Supported frame tags take precedence over stream tags; missing or
                unsupported tags use BT.709 / limited / left for this illustration.
              </p>
              <p className="mt-2 text-xs">
                {video.provenance.view} Native {video.source.pixel_format} samples are retained separately for later
                verification. No exported LUT has been applied.
              </p>
            </InlineDisclosure>
          )}
        </div>
      )}
      {imageError && (
        <Alert variant="error">
          <AlertDescription>{imageError}</AlertDescription>
        </Alert>
      )}
      {camera && video && !videoBusy && !imageError && (
        <CameraVerification key={`${video.source_id}:${frameRevision}`} {...camera} video={video} />
      )}
    </div>
  )

  return (
    <aside
      tabIndex={0}
      className="min-w-0 self-start @min-[64rem]:sticky @min-[64rem]:top-6"
      aria-label={camera ? "Camera video selection" : "Demonstration preview"}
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
        if (camera && event.target instanceof Element && event.target.closest("dialog")) return
        if (!camera && !expanded && event.key.toLowerCase() === "f") {
          event.preventDefault()
          expandRef.current?.click()
        } else if (video && !videoBusy && !event.repeat && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
          event.preventDefault()
          const next = Math.max(
            0,
            Math.min(
              video.frame.count - 1,
              video.frame.index + (event.key === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? 10 : 1),
            ),
          )
          if (next !== video.frame.index) void selectVideoFrame({ index: next })
        }
      }}
    >
      <Card className="overflow-hidden border-white/15 bg-card/95 shadow-2xl backdrop-blur">
        <CardHeader className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div>
            <CardTitle className="text-base">{camera ? "Camera video frame" : "Demonstration"}</CardTitle>
            <CardDescription>
              {camera
                ? "Select a native frame, confirm its interpretation, then verify."
                : "Illustrative band colors on an image or selected video frame."}
            </CardDescription>
          </div>
          <Button
            ref={expandRef}
            aria-keyshortcuts="f"
            hidden={!!camera}
            type="button"
            variant="ghost"
            onClick={() => setExpanded(true)}
          >
            <Expand data-icon="inline-start" aria-hidden="true" />
            Expand preview
          </Button>
        </CardHeader>
        <CardContent className="grid gap-3 pb-4">
          {!camera && (
            <p className="text-sm text-muted-foreground">
              A graded image cannot verify original camera exposure. This demonstration illustrates relative brightness
              and band colors; it does not apply the exported LUT.
            </p>
          )}
          {!expanded && content}
        </CardContent>
      </Card>
      <PreviewDialog
        open={expanded}
        onClose={() => setExpanded(false)}
        title="Expanded demonstration"
        closeLabel="Close preview"
        returnFocus={expandRef}
      >
        <p className="mb-3 text-sm text-muted-foreground">
          Illustration only. A graded image cannot verify original camera exposure; this does not apply the exported
          LUT.
        </p>
        {expanded && content}
      </PreviewDialog>
    </aside>
  )
}

function WorkbenchPreview({
  preview,
  setup,
  catalog,
  browserOnly,
}: {
  preview: Preview | null
  setup: Setup
  catalog: Catalog
  browserOnly: boolean
}) {
  const [mode, setMode] = useState("Camera-matched")
  const [sourceKind, setSourceKind] = useState("Still")
  if (browserOnly) return <BrowserVerification setup={setup} />
  return (
    <div className="grid min-w-0 self-start gap-3 @min-[64rem]:sticky @min-[64rem]:top-6">
      <RadioChoices value={mode} onChange={setMode} className="flex-row flex-wrap">
        <legend className="mb-2 w-full text-sm font-medium">Preview mode</legend>
        {["Demonstration", "Camera-matched"].map((choice) => (
          <RadioChoice key={choice} value={choice}>
            {choice}
          </RadioChoice>
        ))}
      </RadioChoices>
      {mode === "Camera-matched" && (
        <RadioChoices value={sourceKind} onChange={setSourceKind} className="flex-row flex-wrap gap-3">
          <legend className="w-full">Camera source</legend>
          {["Still", "Video"].map((kind) => (
            <RadioChoice key={kind} value={kind} className="border-0 px-0 has-checked:bg-transparent">
              {kind}
            </RadioChoice>
          ))}
        </RadioChoices>
      )}
      {mode === "Demonstration" ? (
        <LutImagePreview key="demo" preview={preview} />
      ) : sourceKind === "Video" ? (
        <LutImagePreview
          key="camera"
          preview={null}
          camera={{ setup, interpretations: catalog.source_interpretations ?? {} }}
        />
      ) : (
        <CameraVerification setup={setup} interpretations={catalog.source_interpretations ?? {}} />
      )}
    </div>
  )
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

function InfoTooltip({ text }: { text: string }) {
  return <ContextHelp label="About cube size">{text}</ContextHelp>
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
  const [preview, setPreview] = useState<Preview | null>(null)
  const [validationError, setValidationError] = useState("")
  const [status, setStatus] = useState("")
  const [saveStatus, setSaveStatus] = useState("")
  const setLoadStatus = (value: string) => dispatch({ type: "load-status", value })
  const setBandStatus = (value: string) => dispatch({ type: "band-status", value })
  const [deletingPreset, setDeletingPreset] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const workerRef = useRef<AbortController | null>(null)
  const [setupPresets, setSetupPresets] = useState<SetupPreset[]>([])
  const [presetsBlocked, setPresetsBlocked] = useState(true)
  const [sessionReady, setSessionReady] = useState(false)
  const [startingLut, setStartingLut] = useState(false)
  const [returningToEditor, setReturningToEditor] = useState(false)
  const [newLutError, setNewLutError] = useState("")
  const [workspaceId, setWorkspaceId] = useState(0)
  const newLutTrigger = useRef<HTMLElement | null>(null)
  const [exportDestination, setExportDestination] = useState<ExportDestination>("general")
  const [sessionBlocked, setSessionBlocked] = useState(false)
  const [sessionStatus, setSessionStatus] = useState("")
  const sessionProblem = sessionBlocked || /^(Could not|Session not saved)/.test(sessionStatus)
  const [sessionRetry, setSessionRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void Effect.runPromise(
      Effect.all({
        presets: Effect.result(readSetupPresets(() => window.localStorage)),
        session: Effect.result(readWorkspaceSession(() => window.localStorage)),
      }),
      { signal: controller.signal },
    )
      .then(({ presets, session }) => {
        if (controller.signal.aborted) return
        if (Result.isSuccess(presets)) {
          setSetupPresets(presets.success)
          setPresetsBlocked(false)
        } else dispatch({ type: "load-status", value: presets.failure.message })
        if (Result.isFailure(session)) {
          setSessionBlocked(true)
          setSessionStatus(session.failure.message)
        } else if (session.success) {
          dispatch({ type: "load-start", request: -1 })
          dispatch({
            type: "load-commit",
            request: -1,
            setup: session.success,
            message: "Last session restored. Reselect any camera media to verify; media files are not stored.",
          })
          setSessionStatus("Last session restored on this device.")
        } else if (!window.LUT_BUILDER_SETUP) {
          setStartingLut(true)
        }
        setSessionReady(true)
      })
      .catch(() => {
        /* An aborted mount must not replace the next mount's state. */
      })
    return () => controller.abort()
  }, [])
  useEffect(() => {
    if (!sessionReady || sessionBlocked || isLoadingSetup || startingLut) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void Effect.runPromise(Effect.result(writeWorkspaceSession(() => window.localStorage, setup)), {
        signal: controller.signal,
      })
        .then((result) => {
          if (controller.signal.aborted) return
          setSessionStatus(
            Result.isFailure(result)
              ? result.failure.message
              : "Session saved on this device. Media must be reselected after reopening.",
          )
        })
        .catch(() => undefined)
    }, 500)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [setup, sessionReady, sessionBlocked, isLoadingSetup, sessionRetry, startingLut])
  const [presetName, setPresetName] = useState("")
  const [selectedPreset, setSelectedPreset] = useState("")
  const replacingPreset = setupPresets.some(
    (preset) => preset.name.toLocaleLowerCase() === presetName.trim().toLocaleLowerCase(),
  )
  const [stopIncrement, setStopIncrement] = useState<1 | 0.5 | 0.25>(0.25)
  const [graphRange, setGraphRange] = useState(7)
  const [paletteRevision, setPaletteRevision] = useState(0)
  const [removingBandIndex, setRemovingBandIndex] = useState<number | null>(null)
  const importInput = useRef<HTMLInputElement>(null)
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

  useEffect(() => {
    if (!runtime.capabilities.remotePreview) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const next = await Effect.runPromise(runtime.preview(setup), { signal: controller.signal })
        if (!controller.signal.aborted) {
          setPreview(next)
          setValidationError("")
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setValidationError(error instanceof Error ? error.message : "Preview failed")
        }
      }
    }, 250)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [setup, runtime])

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

  async function generate() {
    if (isGenerating || isLoadingSetup) return
    if (exportCompatibility(setup, exportDestination).length) return
    setIsGenerating(true)
    setStatus(`Generating ${setup.cube_size}³ LUT…`)
    const controller = runtime.capabilities.cancellableGeneration ? new AbortController() : null
    if (controller) workerRef.current = controller
    try {
      const outcome = await Effect.runPromise(
        Effect.result(
          runtime.generate(setup, destinationFilename(setup, exportDestination), (progress) => {
            setStatus(`Generating ${setup.cube_size}³ LUT… ${Math.floor(progress * 10) * 10}%`)
          }),
        ),
        { signal: controller?.signal },
      )
      if (Result.isFailure(outcome)) throw outcome.failure
      const artifact = outcome.success
      const link = document.createElement("a")
      const url = URL.createObjectURL(artifact.blob)
      link.href = url
      link.download = artifact.filename
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setStatus(browserOnly ? "LUT downloaded. Calculations stayed on this device." : "LUT downloaded.")
    } catch (error) {
      setStatus(
        controller?.signal.aborted
          ? "Generation cancelled."
          : error instanceof Error
            ? error.message
            : "Generation failed",
      )
    } finally {
      if (workerRef.current === controller) workerRef.current = null
      setIsGenerating(false)
    }
  }

  async function importFile(file: File) {
    await Effect.runPromise(setupReplacement.file(file), { signal: setupLoads.current?.signal }).catch(() => undefined)
  }

  function downloadConfig() {
    const link = document.createElement("a")
    link.href = URL.createObjectURL(new Blob([exportSetup(setup)], { type: "application/json" }))
    link.download = outputFilename(setup).replace(/\.cube$/i, ".json")
    link.click()
    URL.revokeObjectURL(link.href)
    setSaveStatus("Setup file exported.")
  }

  function saveCurrentPreset() {
    if (presetsBlocked) return
    void Effect.runPromise(saveSetupPreset(() => window.localStorage, setupPresets, presetName, setup))
      .then((next) => {
        setSetupPresets(next)
        setPresetName("")
        setSaveStatus("Named LUT setup saved in this browser.")
      })
      .catch((error: unknown) => setSaveStatus(error instanceof Error ? error.message : "Could not save this preset."))
  }

  function applySelectedExposurePreset(preset: ExposurePreset, arrangement?: BandPreset) {
    setPalettePreview(null)
    setPaletteRevision((value) => value + 1)
    setRemovingBandIndex(null)
    editSetup((current) => applyExposurePreset(current, catalog.palette, preset, arrangement), 0)
    setBandStatus("")
    toast.add({ title: "Preset applied", description: "Edit or undo in Bands.", type: "success" })
  }

  async function loadPreset() {
    const preset = setupPresets.find((item) => item.name === selectedPreset)
    if (!preset) return
    await Effect.runPromise(setupReplacement.preset(preset), { signal: setupLoads.current?.signal }).catch(
      () => undefined,
    )
  }

  function removePreset() {
    if (presetsBlocked) return
    void Effect.runPromise(deleteSetupPreset(() => window.localStorage, setupPresets, selectedPreset))
      .then((next) => {
        setSetupPresets(next)
        setSelectedPreset("")
        setDeletingPreset(false)
        setLoadStatus("Named LUT setup deleted from this browser.")
      })
      .catch((error: unknown) =>
        setLoadStatus(
          error instanceof Error
            ? error.message
            : "Could not update browser storage. Export your setup as JSON to keep a copy.",
        ),
      )
  }

  function downloadSessionBackup() {
    void Effect.runPromise(workspaceSessionBackup(() => window.localStorage))
      .then((raw) => {
        if (raw === null)
          return setSessionStatus("No saved session backup is available. Export your current setup instead.")
        const url = URL.createObjectURL(new Blob([raw], { type: "application/json" }))
        const link = document.createElement("a")
        link.href = url
        link.download = "lut-builder-session-backup.json"
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      })
      .catch((error: unknown) =>
        setSessionStatus(error instanceof Error ? error.message : "Could not read the saved session."),
      )
  }

  function downloadPresetsBackup() {
    void Effect.runPromise(setupPresetsBackup(() => window.localStorage))
      .then((raw) => {
        if (raw === null) return setLoadStatus("No saved library backup is available.")
        const url = URL.createObjectURL(new Blob([raw], { type: "application/json" }))
        const link = document.createElement("a")
        link.href = url
        link.download = "lut-builder-saved-library-backup.json"
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      })
      .catch((error: unknown) =>
        setLoadStatus(error instanceof Error ? error.message : "Could not download the saved library."),
      )
  }

  function replaceDamagedLibrary() {
    void Effect.runPromise(deleteSetupPreset(() => window.localStorage, [], ""))
      .then(() => {
        setSetupPresets([])
        setSelectedPreset("")
        setPresetsBlocked(false)
        setLoadStatus("Saved library replaced. Import individual setups from your backup to recover them.")
      })
      .catch((error: unknown) =>
        setLoadStatus(error instanceof Error ? error.message : "Could not replace the saved library."),
      )
  }

  const locked = isGenerating || isLoadingSetup || !sessionReady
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
                    <Radio value={value} />
                    {bandModes[value].title}
                    <span className="sr-only"> {bandModes[value].description}</span>
                  </label>
                ))}
              </RadioChoices>
            </>
          }
          illustration={() => (
            <section id="photo-result" className="flex min-w-0 flex-col gap-4">
              <h3 className="text-base font-semibold">Quick illustration</h3>
              <p className="text-sm text-muted-foreground">
                Try sample scenes or a display photo. This illustrates the look; it does not measure camera exposure.
              </p>
              <ReferencePreview
                setup={palettePreview?.valid ? palettePreview.setup : setup}
                draft={Boolean(palettePreview?.valid)}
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
                          ? updateFillBoundary(current, index, stop, movementIncrement)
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
              {sessionReady && presetsBlocked && loadStatus && (
                <Alert variant="error" className="p-3">
                  <AlertDescription>{loadStatus}</AlertDescription>
                </Alert>
              )}
              {sessionProblem && (
                <p className="workspace-session-error" role="alert">
                  {sessionStatus}
                </p>
              )}
              {sessionBlocked && (
                <div className="grid gap-2 p-3">
                  <Button type="button" variant="outline" onClick={downloadSessionBackup}>
                    <Download data-icon="inline-start" aria-hidden="true" />
                    Download saved session backup
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setSessionBlocked(false)
                      setSessionRetry((value) => value + 1)
                    }}
                  >
                    <RefreshCw data-icon="inline-start" aria-hidden="true" />
                    Replace saved session with current setup
                  </Button>
                </div>
              )}
              {!sessionBlocked && sessionStatus.startsWith("Could not") && (
                <Button type="button" variant="outline" onClick={() => setSessionRetry((value) => value + 1)}>
                  <RefreshCw data-icon="inline-start" aria-hidden="true" />
                  Retry session save
                </Button>
              )}
            </>
          }
        >
          <WorkspacePanel value="files">
            <p className="workspace-session-status" role="status">
              {!sessionProblem ? sessionStatus || (!sessionReady ? "Restoring workspace…" : "") : ""}
            </p>
            <div
              className={loadStatus || isLoadingSetup || previousSetup ? "workspace-feedback" : "sr-only"}
              role="group"
              aria-label="Setup loading feedback"
            >
              <p role="status" className="text-sm">
                {isLoadingSetup ? "Loading setup…" : loadStatus}
              </p>
              {previousSetup && (
                <Button type="button" variant="outline" onClick={setupReplacement.restore}>
                  <History data-icon="inline-start" aria-hidden="true" />
                  Restore previous setup
                </Button>
              )}
            </div>
            <section aria-label="Load setup">
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-medium">
                  Saved setup in this browser
                  <NativeSelect
                    id="saved-setup"
                    className={fieldClass}
                    value={selectedPreset}
                    onChange={(event) => {
                      setSelectedPreset(event.target.value)
                      setDeletingPreset(false)
                    }}
                  >
                    <option value="">Choose a setup</option>
                    {setupPresets.map((preset) => (
                      <option key={preset.name} value={preset.name}>
                        {preset.name}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                <div className="flex flex-wrap items-end gap-2">
                  <Button type="button" variant="outline" disabled={!selectedPreset} onClick={() => void loadPreset()}>
                    <FolderOpen data-icon="inline-start" aria-hidden="true" />
                    Load setup
                  </Button>
                  <Button
                    type="button"
                    variant={deletingPreset ? "destructive" : "ghost"}
                    disabled={!selectedPreset}
                    onClick={() => (deletingPreset ? removePreset() : setDeletingPreset(true))}
                  >
                    <Trash2 data-icon="inline-start" aria-hidden="true" />
                    {deletingPreset ? "Confirm delete setup" : "Delete setup"}
                  </Button>
                  {deletingPreset && (
                    <Button type="button" variant="outline" onClick={() => setDeletingPreset(false)}>
                      <X data-icon="inline-start" aria-hidden="true" />
                      Keep setup
                    </Button>
                  )}
                  <Button type="button" variant="outline" onClick={() => importInput.current?.click()}>
                    <Upload data-icon="inline-start" aria-hidden="true" />
                    Import setup file
                  </Button>
                  <input
                    ref={importInput}
                    className="sr-only"
                    tabIndex={-1}
                    aria-label="Import setup JSON file"
                    type="file"
                    accept="application/json,.json"
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      if (file) void importFile(file)
                      event.target.value = ""
                    }}
                  />
                </div>
                {deletingPreset && (
                  <p role="alert" className="text-sm sm:col-span-2">
                    Delete “{selectedPreset}” from this browser? This cannot be undone. Your current editing setup will
                    stay open.
                  </p>
                )}
              </div>
            </section>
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
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-medium">Sampling precision</span>
                        <InfoTooltip text="Higher cube sizes sample the transform more precisely but produce larger LUT files and take longer to generate." />
                      </div>
                      <ChoiceField
                        label="Cube size"
                        value={String(setup.cube_size)}
                        onChange={(value) => patchSetup({ cube_size: Number(value) })}
                        options={[17, 33, 65].map((size) => ({ value: String(size), label: `${size}³` }))}
                      />
                    </Field>
                    <label className="flex items-center gap-2 text-sm font-medium">
                      <Checkbox
                        checked={setup.monochrome}
                        disabled={setup.fill_mode || Boolean(setup.imported_lut)}
                        onCheckedChange={(e: boolean) => patchSetup({ monochrome: e })}
                      />
                      Monochrome base
                    </label>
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
                  {validationError && (
                    <Alert variant="error">
                      <AlertDescription>{validationError}</AlertDescription>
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
                      onCheckedChange={(e: boolean) => patchSetup({ low_signal_warning: e })}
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
                      onCheckedChange={(e: boolean) => patchSetup({ high_signal_warning: e })}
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
            <Card>
              <CardHeader>
                <CardTitle className="workspace-section-heading">
                  <h2>Save setup · optional</h2>
                </CardTitle>
                <CardDescription>Keep your settings for next time.</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] items-end gap-3">
                <label className="grid gap-1 text-sm font-medium">
                  Preset name
                  <Input
                    id="setup-name"
                    className={fieldClass}
                    value={presetName}
                    onChange={(event) => setPresetName(event.target.value)}
                    maxLength={80}
                  />
                </label>
                <Button type="button" variant="outline" disabled={presetsBlocked} onClick={saveCurrentPreset}>
                  <Save data-icon="inline-start" aria-hidden="true" />
                  {replacingPreset ? "Replace saved setup" : "Save current setup"}
                </Button>
                {presetsBlocked && sessionReady && (
                  <div className="grid gap-2 sm:col-span-2">
                    <p className="text-sm">
                      Saved setups could not be read. Saving is blocked to protect your existing work. Download the raw
                      library backup before replacing it; replacement deletes every saved entry. Your current session is
                      kept separately.
                    </p>
                    <Button type="button" variant="outline" onClick={downloadPresetsBackup}>
                      <Download data-icon="inline-start" aria-hidden="true" />
                      Download saved library backup
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="border-destructive/40 text-foreground"
                      onClick={replaceDamagedLibrary}
                    >
                      <Trash2 data-icon="inline-start" aria-hidden="true" />
                      Replace saved library with an empty library
                    </Button>
                  </div>
                )}
                <Button type="button" variant="outline" onClick={downloadConfig}>
                  <Download data-icon="inline-start" aria-hidden="true" />
                  Export setup file
                </Button>
                {replacingPreset && (
                  <p className="text-sm sm:col-span-2">
                    A setup named “{presetName.trim()}” is already saved. Replacing it overwrites that saved copy.
                  </p>
                )}
                <p role="status" className="text-sm sm:col-span-2">
                  {saveStatus}
                </p>
              </CardContent>
            </Card>
          </WorkspacePanel>
          <WorkspacePanel value="export">
            <aside className="grid min-w-0 gap-6" aria-label="LUT output">
              <Card id="export" className="scroll-mt-6">
                <CardContent className="grid gap-2">
                  <ExportHandoff
                    setup={setup}
                    destination={exportDestination}
                    onDestination={setExportDestination}
                    onCameraSettings={() =>
                      patchSetup({ profile: "Panasonic V-Log", cube_size: 33, legal_range: false })
                    }
                  />
                  <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Output · {setup.cube_size}³ .cube
                  </span>
                  <output className="break-all font-mono text-sm" aria-label="Output filename preview">
                    {destinationFilename(setup, exportDestination)}
                  </output>
                  <p className="text-sm">
                    {setup.profile} → {setup.target}
                    {setup.imported_lut ? ` / ${setup.imported_lut.output_transfer}` : ""}
                  </p>
                  <p className="text-sm">
                    {setup.legal_range ? "Legal/video range" : "Full range"} ·{" "}
                    {setup.band_mode === "stops" ? "Exposure stops" : "IRE"} ·{" "}
                    {setup.fill_mode ? "Fill zones" : setup.monochrome ? "Bands on monochrome" : "Bands on color"}
                  </p>
                  <BandStrip setup={setup} minimum={graphMinimum} maximum={graphMaximum} />
                  <ul aria-label="Output band colors and boundaries" className="grid gap-1">
                    {setup.bands.map((band, index) => (
                      <li key={index} className="flex items-center gap-2 text-xs">
                        <span
                          aria-hidden="true"
                          className="size-3 shrink-0 rounded-sm"
                          style={{ backgroundColor: band.color }}
                        />
                        <span>{formatBandRange(setup, index)}</span>
                      </li>
                    ))}
                  </ul>
                  {[
                    [setup.low_signal_warning, "Low recorded signal", setup.low_signal_hex],
                    [setup.high_signal_warning, "High recorded signal", setup.high_signal_hex],
                  ].map(
                    ([enabled, label, color]) =>
                      enabled && (
                        <p key={String(label)} className="flex items-center gap-2 text-xs">
                          <span
                            aria-hidden="true"
                            className="size-3 rounded-full border"
                            style={{ backgroundColor: String(color) }}
                          />
                          {label}
                        </p>
                      ),
                  )}
                  {palettePreview && (
                    <div className="grid gap-2">
                      <p className="text-xs text-muted-foreground" role="status">
                        Your palette preview is not applied. This download uses the current band colors.
                      </p>
                      <Button type="button" variant="outline" data-workspace-action="review-palette">
                        Review palette
                      </Button>
                    </div>
                  )}
                  {browserOnly && (
                    <p className="text-xs text-muted-foreground">
                      Generated on this device. Export JSON to back up your setup; browser storage does not sync and may
                      be cleared.
                    </p>
                  )}
                </CardContent>
                <CardFooter className="flex flex-wrap gap-3">
                  <Button
                    size="lg"
                    className="w-full"
                    disabled={
                      isGenerating ||
                      Boolean(validationError) ||
                      exportCompatibility(setup, exportDestination).length > 0
                    }
                    onClick={generate}
                  >
                    {isGenerating ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <Download data-icon="inline-start" aria-hidden="true" />
                    )}
                    {isGenerating ? "Generating…" : "Download LUT"}
                  </Button>
                  <p className="min-h-5 w-full text-sm text-muted-foreground" role="status" aria-live="polite">
                    {status}
                  </p>
                </CardFooter>
              </Card>
            </aside>
          </WorkspacePanel>
          {browserOnly && isGenerating && (
            <Button type="button" variant="outline" onClick={() => workerRef.current?.abort()}>
              <X data-icon="inline-start" aria-hidden="true" />
              Cancel generation
            </Button>
          )}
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
