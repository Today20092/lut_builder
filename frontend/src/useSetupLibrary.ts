import { useEffect, useState } from "react"
import { Effect, Result } from "effect"
import { downloadBlob } from "./downloadBlob"
import { exportSetup, type Setup } from "./editor"
import { outputFilename } from "./outputFilename"
import {
  deleteSetupPreset,
  readSetupPresets,
  replaceSetupPresets,
  saveSetupPreset,
  setupPresetsBackup,
  type SetupPreset,
} from "./setupPresets"

type LibraryState =
  | { kind: "loading" }
  | { kind: "ready"; presets: SetupPreset[] }
  /** The stored library could not be read; saving stays blocked until the user replaces it. */
  | { kind: "damaged"; message: string }

const storage = () => window.localStorage

async function readLibrary(signal?: AbortSignal): Promise<LibraryState> {
  const result = await Effect.runPromise(Effect.result(readSetupPresets(storage)), { signal })
  return Result.isSuccess(result)
    ? { kind: "ready", presets: result.success }
    : { kind: "damaged", message: result.failure.message }
}

/** Named setups saved in this browser, with their own messages. `onStatus` reports routine results. */
export function useSetupLibrary(setup: Setup, onStatus: (message: string) => void) {
  const [state, setState] = useState<LibraryState>({ kind: "loading" })
  const [saveFeedback, setSaveFeedback] = useState<{ kind: "done" | "failed"; message: string } | null>(null)
  const [deleteError, setDeleteError] = useState("")
  const [name, setName] = useState("")
  const [selected, setSelected] = useState("")
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const presets = state.kind === "ready" ? state.presets : []

  useEffect(() => {
    const controller = new AbortController()
    void readLibrary(controller.signal)
      .then((stored) => {
        if (!controller.signal.aborted) setState(stored)
      })
      .catch(() => {
        /* An aborted mount must not replace the next mount's state. */
      })
    return () => controller.abort()
  }, [])

  async function save() {
    const result = await Effect.runPromise(Effect.result(saveSetupPreset(storage, name, setup)))
    if (Result.isFailure(result)) {
      setSaveFeedback({ kind: "failed", message: result.failure.message })
      // Another tab may have changed or damaged the library; show what is stored now.
      return setState(await readLibrary())
    }
    setState({ kind: "ready", presets: result.success })
    setName("")
    setSaveFeedback({ kind: "done", message: "Named LUT setup saved in this browser." })
  }

  async function remove() {
    const result = await Effect.runPromise(Effect.result(deleteSetupPreset(storage, selected)))
    if (Result.isFailure(result)) {
      setDeleteError(result.failure.message)
      return setState(await readLibrary())
    }
    setState({ kind: "ready", presets: result.success })
    select("")
    onStatus("Named LUT setup deleted from this browser.")
  }

  function select(next: string) {
    setSelected(next)
    setConfirmingDelete(false)
    setDeleteError("")
  }

  async function downloadBackup() {
    const result = await Effect.runPromise(Effect.result(setupPresetsBackup(storage)))
    if (Result.isFailure(result)) setSaveFeedback({ kind: "failed", message: result.failure.message })
    else if (result.success === null)
      setSaveFeedback({ kind: "failed", message: "No saved library backup is available." })
    else downloadBlob(new Blob([result.success], { type: "application/json" }), "lut-builder-saved-library-backup.json")
  }

  async function replaceDamaged() {
    const result = await Effect.runPromise(Effect.result(replaceSetupPresets(storage, [])))
    if (Result.isFailure(result)) return setSaveFeedback({ kind: "failed", message: result.failure.message })
    setState({ kind: "ready", presets: [] })
    select("")
    setSaveFeedback({
      kind: "done",
      message: "Saved library replaced. Import individual setups from your backup to recover them.",
    })
  }

  function exportFile() {
    downloadBlob(
      new Blob([exportSetup(setup)], { type: "application/json" }),
      outputFilename(setup).replace(/\.cube$/i, ".json"),
    )
    setSaveFeedback({ kind: "done", message: "Setup file exported." })
  }

  return {
    state,
    presets,
    name,
    setName,
    replacing: presets.some((preset) => preset.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase()),
    save,
    saveFeedback,
    exportFile,
    selected,
    select,
    confirmingDelete,
    setConfirmingDelete,
    remove,
    deleteError,
    downloadBackup,
    replaceDamaged,
  }
}
