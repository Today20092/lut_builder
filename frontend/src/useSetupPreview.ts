import { useEffect, useState } from "react"
import { Effect, Result } from "effect"
import type { Setup } from "./editor"
import { decodeSetup } from "./setupSchema"
import type { createWorkspaceRuntime, Preview } from "./workspaceRuntime"

/** Only an invalid setup stops a download: a failed preview request says nothing about the setup. */
export type SetupProblem = { kind: "invalid" | "preview-failed"; message: string }

export function useSetupPreview(runtime: ReturnType<typeof createWorkspaceRuntime>, setup: Setup) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [problem, setProblem] = useState<SetupProblem | null>(null)
  useEffect(() => {
    if (!runtime.capabilities.remotePreview) return
    const controller = new AbortController()
    const check = Effect.gen(function* () {
      const result = yield* Effect.result(runtime.preview(setup))
      if (Result.isSuccess(result)) return { preview: result.success, problem: null }
      const validation = yield* Effect.result(decodeSetup(setup))
      const kind = Result.isFailure(validation) ? "invalid" : "preview-failed"
      return { problem: { kind, message: result.failure.message } satisfies SetupProblem }
    })
    const timer = window.setTimeout(() => {
      void Effect.runPromise(check, { signal: controller.signal })
        .then((next) => {
          if (controller.signal.aborted) return
          if (next.preview) setPreview(next.preview)
          setProblem(next.problem)
        })
        .catch(() => undefined)
    }, 250)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [setup, runtime])
  return { preview, problem }
}
