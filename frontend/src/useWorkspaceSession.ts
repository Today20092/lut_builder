import { useEffect, useState } from "react"
import { Effect, Result } from "effect"
import { downloadBlob } from "./downloadBlob"
import type { Setup } from "./editor"
import { readWorkspaceSession, workspaceSessionBackup, writeWorkspaceSession } from "./setupPresets"
import { SetupValidationError } from "./setupSchema"

export type SessionStatus =
  | { kind: "restoring" | "ready" | "restored" | "saved" }
  /** The stored session could not be read; nothing is written over it until the user decides. */
  | { kind: "unreadable"; message: string }
  | { kind: "invalid-setup"; message: string }
  | { kind: "save-failed"; message: string }

const storage = () => window.localStorage

/** Restores the last session once, then saves every change to `setup` unless `paused`. */
export function useWorkspaceSession({
  setup,
  paused,
  onRead,
}: {
  setup: Setup
  paused: boolean
  /** Must be stable; receives null when no session was stored. */
  onRead: (session: Setup | null) => void
}) {
  const [status, setStatus] = useState<SessionStatus>({ kind: "restoring" })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void Effect.runPromise(Effect.result(readWorkspaceSession(storage)), { signal: controller.signal })
      .then((session) => {
        if (controller.signal.aborted) return
        if (Result.isFailure(session)) {
          setStatus({ kind: "unreadable", message: session.failure.message })
          return
        }
        onRead(session.success)
        setStatus({ kind: session.success ? "restored" : "ready" })
      })
      .catch(() => {
        /* An aborted mount must not replace the next mount's state. */
      })
    return () => controller.abort()
  }, [onRead])

  const ready = status.kind !== "restoring"
  const saving = ready && status.kind !== "unreadable" && !paused
  useEffect(() => {
    if (!saving) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void Effect.runPromise(Effect.result(writeWorkspaceSession(storage, setup)), { signal: controller.signal })
        .then((result) => {
          if (controller.signal.aborted) return
          if (Result.isSuccess(result)) return setStatus({ kind: "saved" })
          const { cause, message } = result.failure
          setStatus({ kind: cause instanceof SetupValidationError ? "invalid-setup" : "save-failed", message })
        })
        .catch(() => undefined)
    }, 500)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [setup, saving, attempt])

  function downloadBackup() {
    const explain = (message: string) => setStatus({ kind: "unreadable", message })
    void Effect.runPromise(Effect.result(workspaceSessionBackup(storage))).then((result) => {
      if (Result.isFailure(result)) explain(result.failure.message)
      else if (result.success === null)
        explain("No saved session backup is available. Export your current setup instead.")
      else downloadBlob(new Blob([result.success], { type: "application/json" }), "lut-builder-session-backup.json")
    })
  }

  return {
    status,
    ready,
    downloadBackup,
    replaceStored: () => setStatus({ kind: "ready" }),
    retrySave: () => setAttempt((value) => value + 1),
  }
}
