import { useRef, useState } from "react"
import { Effect, Result } from "effect"
import { downloadBlob } from "./downloadBlob"
import type { Setup } from "./editor"
import { destinationFilename, exportCompatibility, type ExportDestination } from "./exportDestination"
import type { createWorkspaceRuntime } from "./workspaceRuntime"

export function useLutExport(runtime: ReturnType<typeof createWorkspaceRuntime>, setup: Setup) {
  const [destination, setDestination] = useState<ExportDestination>("general")
  const [status, setStatus] = useState("")
  const [downloaded, setDownloaded] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const generation = useRef<AbortController | null>(null)
  const { browserOnly } = runtime

  async function generate() {
    if (isGenerating || exportCompatibility(setup, destination).length) return
    setIsGenerating(true)
    setDownloaded(false)
    setStatus(`Generating ${setup.cube_size}³ LUT…`)
    const controller = runtime.capabilities.cancellableGeneration ? new AbortController() : null
    if (controller) generation.current = controller
    try {
      const outcome = await Effect.runPromise(
        Effect.result(
          runtime.generate(setup, destinationFilename(setup, destination), (progress) => {
            setStatus(`Generating ${setup.cube_size}³ LUT… ${Math.floor(progress * 10) * 10}%`)
          }),
        ),
        { signal: controller?.signal },
      )
      if (Result.isFailure(outcome)) throw outcome.failure
      downloadBlob(outcome.success.blob, outcome.success.filename)
      setDownloaded(true)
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
      if (generation.current === controller) generation.current = null
      setIsGenerating(false)
    }
  }

  return {
    browserOnly,
    destination,
    setDestination,
    status,
    downloaded,
    isGenerating,
    generate,
    cancel: () => generation.current?.abort(),
  }
}
