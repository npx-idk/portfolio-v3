"use client"

import { useEffect } from "react"
import { ArrowLeftIcon } from "@phosphor-icons/react"
import { Button } from "@/components/ui/button"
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
      <Button
        variant="outline"
        size="lg"
        aria-label="Leave Sealed Hello and go back to the portfolio"
        onClick={() => {
          playClose()
          onClose()
        }}
        className="absolute left-[max(16px,env(safe-area-inset-left))] top-[max(12px,env(safe-area-inset-top))] z-10 bg-white font-mono"
      >
        <ArrowLeftIcon weight="bold" />
        <span className="hidden sm:inline">Back to portfolio</span>
        <span className="sm:hidden">Portfolio</span>
      </Button>
    </div>
  )
}
