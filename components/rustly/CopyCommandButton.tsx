"use client"

import { useState } from "react"

type Status = "idle" | "busy" | "copied" | "error"

const LABEL: Record<Status, string> = {
  idle: "Copy command",
  busy: "Copying…",
  copied: "Copied",
  error: "Couldn't copy · try again",
}

/** Fetches a fresh shell command (with a signed one-hour link) and puts it on the clipboard. */
export default function CopyCommandButton({ exerciseId }: { exerciseId: string }) {
  const [status, setStatus] = useState<Status>("idle")

  async function copy() {
    setStatus("busy")
    try {
      const res = await fetch(`/api/rustly/exercises/${encodeURIComponent(exerciseId)}/command`)
      if (!res.ok) throw new Error(String(res.status))
      const { command } = (await res.json()) as { command: string }
      await navigator.clipboard.writeText(command)
      setStatus("copied")
      setTimeout(() => setStatus("idle"), 2000)
    } catch {
      setStatus("error")
    }
  }

  return (
    <button type="button" className="r-btn r-btn-ghost" disabled={status === "busy"} onClick={copy} aria-live="polite">
      {LABEL[status]}
    </button>
  )
}
