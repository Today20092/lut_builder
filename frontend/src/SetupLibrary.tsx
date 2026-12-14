import { useRef } from "react"
import { Download, FolderOpen, History, Save, Trash2, Upload, X } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import type { SetupPreset } from "./setupPresets"
import type { useSetupLibrary } from "./useSetupLibrary"

type Library = ReturnType<typeof useSetupLibrary>

export function LibraryProblem({ library }: { library: Library }) {
  if (library.state.kind !== "damaged") return null
  return (
    <Alert variant="destructive" className="p-3">
      <AlertDescription>{library.state.message}</AlertDescription>
    </Alert>
  )
}

export function LoadSetup({
  library,
  loadStatus,
  isLoading,
  canRestore,
  onLoad,
  onImport,
  onRestore,
}: {
  library: Library
  loadStatus: string
  isLoading: boolean
  canRestore: boolean
  onLoad: (preset: SetupPreset) => void
  onImport: (file: File) => void
  onRestore: () => void
}) {
  const importInput = useRef<HTMLInputElement>(null)
  const { presets, selected, select, confirmingDelete, setConfirmingDelete } = library
  const preset = presets.find((item) => item.name === selected)
  return (
    <>
      <div
        className={loadStatus || isLoading || canRestore ? "workspace-feedback" : "sr-only"}
        role="group"
        aria-label="Setup loading feedback"
      >
        <p role="status" className="text-sm">
          {isLoading ? "Loading setup…" : loadStatus}
        </p>
        {canRestore && (
          <Button type="button" variant="outline" onClick={onRestore}>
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
              className="w-full min-w-0"
              value={selected}
              onChange={(event) => select(event.target.value)}
            >
              <option value="">Choose a setup</option>
              {presets.map(({ name }) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </NativeSelect>
          </label>
          <div className="flex flex-wrap items-end gap-2">
            <Button type="button" variant="outline" disabled={!preset} onClick={() => preset && onLoad(preset)}>
              <FolderOpen data-icon="inline-start" aria-hidden="true" />
              Load setup
            </Button>
            <Button
              type="button"
              variant={confirmingDelete ? "destructive" : "ghost"}
              disabled={!preset}
              onClick={() => (confirmingDelete ? void library.remove() : setConfirmingDelete(true))}
            >
              <Trash2 data-icon="inline-start" aria-hidden="true" />
              {confirmingDelete ? "Confirm delete setup" : "Delete setup"}
            </Button>
            {confirmingDelete && (
              <Button type="button" variant="outline" onClick={() => setConfirmingDelete(false)}>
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
                if (file) onImport(file)
                event.target.value = ""
              }}
            />
          </div>
          {confirmingDelete && (
            <p role="alert" className="text-sm sm:col-span-2">
              Delete “{selected}” from this browser? This cannot be undone. Your current editing setup will stay open.
            </p>
          )}
          {library.deleteError && (
            <Alert variant="destructive" className="sm:col-span-2">
              <AlertDescription>{library.deleteError}</AlertDescription>
            </Alert>
          )}
        </div>
      </section>
    </>
  )
}

export function SaveSetup({ library }: { library: Library }) {
  const { state, name, replacing, saveFeedback } = library
  return (
    <Card>
      <CardHeader>
        <CardTitle className="workspace-section-heading">
          <h4>Save a named copy</h4>
        </CardTitle>
        <CardDescription>
          Your current work is kept on this device by itself. Save a copy to switch between setups.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] items-end gap-3">
        <label className="grid gap-1 text-sm font-medium">
          Setup name
          <Input
            id="setup-name"
            className="w-full min-w-0"
            value={name}
            onChange={(event) => library.setName(event.target.value)}
            maxLength={80}
          />
        </label>
        <Button type="button" variant="outline" disabled={state.kind !== "ready"} onClick={() => void library.save()}>
          <Save data-icon="inline-start" aria-hidden="true" />
          {replacing ? "Replace saved setup" : "Save current setup"}
        </Button>
        {state.kind === "damaged" && (
          <div className="grid gap-2 sm:col-span-2">
            <p className="text-sm">
              Saved setups could not be read. Saving is blocked to protect your existing work. Download the raw library
              backup before replacing it; replacement deletes every saved entry. Your current session is kept
              separately.
            </p>
            <Button type="button" variant="outline" onClick={() => void library.downloadBackup()}>
              <Download data-icon="inline-start" aria-hidden="true" />
              Download saved library backup
            </Button>
            <Button
              type="button"
              variant="outline"
              className="border-destructive/40 text-foreground"
              onClick={() => void library.replaceDamaged()}
            >
              <Trash2 data-icon="inline-start" aria-hidden="true" />
              Replace saved library with an empty library
            </Button>
          </div>
        )}
        <Button type="button" variant="outline" onClick={library.exportFile}>
          <Download data-icon="inline-start" aria-hidden="true" />
          Export setup file
        </Button>
        {replacing && (
          <p className="text-sm sm:col-span-2">
            A setup named “{name.trim()}” is already saved. Replacing it overwrites that saved copy.
          </p>
        )}
        <p role="status" className="text-sm sm:col-span-2">
          {saveFeedback?.kind === "done" && saveFeedback.message}
        </p>
        {saveFeedback?.kind === "failed" && (
          <Alert variant="destructive" className="sm:col-span-2">
            <AlertDescription>{saveFeedback.message}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  )
}
