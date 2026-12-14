import { Download, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { SessionStatus, useWorkspaceSession } from "./useWorkspaceSession"

const routine = {
  restoring: "Restoring workspace…",
  ready: "",
  restored: "Last session restored on this device.",
  saved: "Session saved on this device. Media must be reselected after reopening.",
}

export function SessionStatusLine({ status }: { status: SessionStatus }) {
  return (
    <p className="workspace-session-status" role="status">
      {"message" in status ? "" : routine[status.kind]}
    </p>
  )
}

export function SessionProblem({ session }: { session: ReturnType<typeof useWorkspaceSession> }) {
  const { status } = session
  if (!("message" in status)) return null
  return (
    <>
      <p className="workspace-session-error" role="alert">
        {status.message}
      </p>
      {status.kind === "unreadable" && (
        <div className="grid gap-2 p-3">
          <Button type="button" variant="outline" onClick={session.downloadBackup}>
            <Download data-icon="inline-start" aria-hidden="true" />
            Download saved session backup
          </Button>
          <Button type="button" variant="outline" onClick={session.replaceStored}>
            <RefreshCw data-icon="inline-start" aria-hidden="true" />
            Replace saved session with current setup
          </Button>
        </div>
      )}
      {status.kind === "save-failed" && (
        <Button type="button" variant="outline" onClick={session.retrySave}>
          <RefreshCw data-icon="inline-start" aria-hidden="true" />
          Retry session save
        </Button>
      )}
    </>
  )
}
