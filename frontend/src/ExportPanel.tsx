import { Download, Star, X } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { formatBandRange } from "./bandScale"
import type { Setup } from "./editor"
import { destinationFilename, exportCompatibility } from "./exportDestination"
import { ExportHandoff } from "./ExportHandoff"
import { BandStrip } from "./ExposurePreview"
import { HelpLink } from "./HelpLink"
import { OutputSettings } from "./OutputSettings"
import type { useLutExport } from "./useLutExport"
import type { SetupProblem } from "./useSetupPreview"

type LutExport = ReturnType<typeof useLutExport>

export function ExportPanel({
  setup,
  lutExport,
  problem,
  hasPaletteDraft,
  minimum,
  maximum,
  onOutputChange,
  onCameraSettings,
}: {
  setup: Setup
  lutExport: LutExport
  problem: SetupProblem | null
  hasPaletteDraft: boolean
  minimum: number
  maximum: number
  onOutputChange: (changes: Partial<Setup>) => void
  onCameraSettings: () => void
}) {
  const { browserOnly, destination, status, downloaded, isGenerating, generate } = lutExport
  return (
    <aside className="grid min-w-0 gap-6" aria-label="LUT output">
      <Card id="export" className="scroll-mt-6">
        <CardContent className="grid gap-2">
          <ExportHandoff
            setup={setup}
            destination={destination}
            onDestination={lutExport.setDestination}
            onCameraSettings={onCameraSettings}
          />
          <OutputSettings setup={setup} onChange={onOutputChange} />
          <h3 className="mt-4 font-medium">Summary</h3>
          <output className="break-all font-mono text-sm" aria-label="Output filename preview">
            {destinationFilename(setup, destination)}
          </output>
          <p className="text-sm">
            {setup.profile} → {setup.target}
            {setup.imported_lut ? ` / ${setup.imported_lut.output_transfer}` : ""}
          </p>
          <p className="text-sm">
            {setup.cube_size}³ · {setup.legal_range ? "Legal/video range" : "Full range"} ·{" "}
            {setup.band_mode === "stops" ? "Exposure stops" : "IRE"} ·{" "}
            {setup.fill_mode ? "Fill zones" : setup.monochrome ? "Bands on monochrome" : "Bands on color"}
          </p>
          <BandStrip setup={setup} minimum={minimum} maximum={maximum} />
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
          {hasPaletteDraft && (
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
              Generated on this device. To keep an editable backup, open Setups and help → Export setup file; browser
              storage does not sync and may be cleared.
            </p>
          )}
          {problem && (
            <Alert variant={problem.kind === "invalid" ? "destructive" : "warning"} id="export-problem">
              <AlertTitle>
                {problem.kind === "invalid" ? "Correct this before downloading" : "Preview unavailable"}
              </AlertTitle>
              <AlertDescription>
                <p>{problem.message}</p>
                {problem.kind === "preview-failed" && (
                  <p>You can still download. The setup is checked again when the LUT is generated.</p>
                )}
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
        <CardFooter className="flex flex-wrap gap-3">
          <Button
            size="lg"
            className="w-full"
            disabled={isGenerating || problem?.kind === "invalid" || exportCompatibility(setup, destination).length > 0}
            aria-describedby={problem ? "export-problem" : undefined}
            onClick={() => void generate()}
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
          {downloaded && (
            <>
              <HelpLink href={`${import.meta.env.BASE_URL}docs/save-and-apply/#apply-the-cube`}>
                How to load it on your device
              </HelpLink>
              <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
                If LUT Builder helps you,
                <HelpLink href="https://github.com/Today20092/lut_builder">
                  <Star className="size-4 shrink-0" aria-hidden="true" />
                  star it on GitHub
                </HelpLink>
              </p>
            </>
          )}
        </CardFooter>
      </Card>
    </aside>
  )
}

/** Sits outside the panel, whose controls are disabled while a LUT is generated. */
export function CancelGeneration({ lutExport }: { lutExport: LutExport }) {
  if (!lutExport.browserOnly || !lutExport.isGenerating) return null
  return (
    <Button type="button" variant="outline" className="workspace-cancel" onClick={lutExport.cancel}>
      <X data-icon="inline-start" aria-hidden="true" />
      Cancel generation
    </Button>
  )
}
