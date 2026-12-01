"use client"

import { useEffect } from "react"
import { playClose } from "@/lib/sounds"

/**
 * Opens an app over the whole browser window instead of in a desktop window.
 * Closes on the Close button, on Escape, or when the embedded page posts
 * { type: "sealed-hello:close" } from this site's own origin.
 */
export default function ImmersiveLayer({
  title,
  onClose,
  children,
}: {
  title?: string
  onClose: () => void
  children: React.ReactNode
}) {
  useEffect(() => {
    const close = () => {
      playClose()
      onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      // the scene handles Escape first when a letter or photo is open; it marks the event handled
      if (e.key === "Escape") setTimeout(() => !e.defaultPrevented && close(), 0)
    }
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return
      if (e.data && typeof e.data === "object" && e.data.type === "sealed-hello:close") close()
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener("message", onMessage)
    const overflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("message", onMessage)
      document.body.style.overflow = overflow
    }
  }, [onClose])

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[100] bg-[#F4F2EB]">
      {children}
      <button
        type="button"
        onClick={() => {
          playClose()
          onClose()
        }}
        className="absolute left-[max(16px,env(safe-area-inset-left))] top-[max(12px,env(safe-area-inset-top))] z-10 flex h-9 items-center gap-2 rounded-md border border-[#E5E5E5] bg-white px-3 font-mono text-xs font-medium text-[#0A0A0A] shadow-sm hover:bg-[#F4F2EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#000ECC]"
      >
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        Close
      </button>
    </div>
  )
}
