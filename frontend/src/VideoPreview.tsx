import { useEffect, useRef, useState } from "react"
import { Check, ChevronLeft, ChevronRight, Expand, ImageIcon, ImagePlus, VideoIcon, X } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { NumberField, NumberFieldGroup, NumberFieldInput } from "@/components/ui/number-field"
import { Slider } from "@/components/ui/slider"
import referenceImage from "@/assets/lut-preview-reference.jpg"
import { BrowserVerification } from "./BrowserVerification"
import { CameraVerification, type SourceInterpretations } from "./CameraVerification"
import { overlayForExposure } from "./demonstration"
import type { Setup } from "./editor"
import { isTypingTarget } from "./keyboard"
import { PreviewDialog } from "./PreviewDialog"
import { usePreviewMedia } from "./previewMedia"
import { RadioChoice, RadioChoices } from "./RadioChoices"
import type { Preview } from "./workspaceRuntime"
import { InlineDisclosure } from "./WorkspaceTask"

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
                <NumberFieldInput className="w-full min-w-0" />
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

export function WorkbenchPreview({
  preview,
  setup,
  catalog,
  browserOnly,
}: {
  preview: Preview | null
  setup: Setup
  catalog: { source_interpretations: SourceInterpretations }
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
