"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import { cn } from "@/lib/utils"

export type LightboxItem = { src: string; title: string; meta?: string; w: number; h: number }

const CLAMP_ZOOM = (z: number) => Math.min(4, Math.max(0.5, z))
const LINE = "oklch(0.388506 0.260338 264.1546 / 0.15)"

/**
 * Full-view image browser with zoom, prev/next and dots. Shared by the art gallery
 * (paintings) and Sealed Hello (photos pinned to a letter).
 */
export default function Lightbox({
  items,
  index,
  onIndex,
  onClose,
  unoptimized,
  className,
}: {
  items: LightboxItem[]
  index: number
  onIndex: (i: number) => void
  onClose: () => void
  unoptimized?: boolean
  className?: string
}) {
  const [zoom, setZoom] = useState(1)
  const piece = items[index]
  const n = items.length
  const go = (i: number) => {
    onIndex((i + n) % n)
    setZoom(1)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") go(index - 1)
      if (e.key === "ArrowRight") go(index + 1)
      if (e.key === "Escape") {
        e.preventDefault() // so a surrounding full-screen layer stays open
        onClose()
      }
      if (e.key === "+" || e.key === "=") setZoom((z) => CLAMP_ZOOM(z + 0.25))
      if (e.key === "-") setZoom((z) => CLAMP_ZOOM(z - 0.25))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  if (!piece) return null
  const scale = Math.min(2.2, 520 / Math.max(piece.w, piece.h))

  return (
    <div className={cn("absolute inset-0 z-20 flex flex-col bg-background", className)} role="dialog" aria-label={piece.title}>
      {/* top bar */}
      <div className="flex items-center justify-between px-4 shrink-0" style={{ height: 40, borderBottom: `1px solid ${LINE}` }}>
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-mono text-xs font-semibold truncate" style={{ color: "var(--brand-primary)" }}>{piece.title}</span>
          {piece.meta && (
            <span className="font-mono text-[10px] shrink-0" style={{ color: "var(--brand-primary)", opacity: 0.4 }}>{piece.meta}</span>
          )}
          {n > 1 && (
            <span className="font-mono text-[10px] shrink-0" style={{ color: "var(--brand-primary)", opacity: 0.3 }}>{index + 1} / {n}</span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setZoom((z) => CLAMP_ZOOM(z - 0.25))}
            aria-label="Zoom out"
            className="font-mono text-sm w-6 h-6 flex items-center justify-center border transition-opacity hover:opacity-100"
            style={{ color: "var(--brand-primary)", borderColor: "oklch(0.388506 0.260338 264.1546 / 0.3)", opacity: 0.6 }}
          >−</button>
          <span className="font-mono text-[10px] w-9 text-center" style={{ color: "var(--brand-primary)", opacity: 0.5 }}>{Math.round(zoom * 100)}%</span>
          <button
            onClick={() => setZoom((z) => CLAMP_ZOOM(z + 0.25))}
            aria-label="Zoom in"
            className="font-mono text-sm w-6 h-6 flex items-center justify-center border transition-opacity hover:opacity-100"
            style={{ color: "var(--brand-primary)", borderColor: "oklch(0.388506 0.260338 264.1546 / 0.3)", opacity: 0.6 }}
          >+</button>
          <div className="w-px h-4 mx-1" style={{ backgroundColor: "oklch(0.388506 0.260338 264.1546 / 0.2)" }} />
          <button onClick={onClose} className="font-mono text-xs transition-opacity hover:opacity-100" style={{ color: "var(--brand-primary)", opacity: 0.45 }}>✕ close</button>
        </div>
      </div>

      {/* image area */}
      <div
        className="flex-1 flex items-center justify-center overflow-hidden"
        onWheel={(e) => setZoom((z) => CLAMP_ZOOM(z - e.deltaY * 0.001))}
      >
        <div
          style={{
            position: "relative",
            width: `min(${piece.w * scale}px, 90vw)`,
            aspectRatio: `${piece.w} / ${piece.h}`,
            maxHeight: "calc(100% - 24px)",
            transform: `scale(${zoom})`,
            transition: "transform 0.12s ease",
          }}
        >
          <Image src={piece.src} alt={piece.title} fill sizes={`${Math.round(piece.w * scale)}px`} style={{ objectFit: "contain" }} draggable={false} unoptimized={unoptimized} />
        </div>
      </div>

      {n > 1 && (
        <>
          <button onClick={() => go(index - 1)} aria-label="Previous" className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-lg transition-opacity hover:opacity-100" style={{ color: "var(--brand-primary)", opacity: 0.35, marginTop: 20 }}>←</button>
          <button onClick={() => go(index + 1)} aria-label="Next" className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-lg transition-opacity hover:opacity-100" style={{ color: "var(--brand-primary)", opacity: 0.35, marginTop: 20 }}>→</button>
          <div className="flex justify-center gap-1.5 pb-3 flex-wrap px-8">
            {items.map((_, i) => (
              <button
                key={i}
                aria-label={`Show ${i + 1} of ${n}`}
                onClick={() => go(i)}
                className="rounded-full transition-opacity"
                style={{ width: 6, height: 6, backgroundColor: "var(--brand-primary)", opacity: i === index ? 0.8 : 0.2 }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
