import Image from "next/image"
import { cn } from "@/lib/utils"

/** The white polaroid card used for paintings in the art gallery and for photos in Sealed Hello. */
export default function Polaroid({
  src,
  alt,
  width,
  height,
  title,
  meta,
  unoptimized,
  className,
  children,
}: {
  src: string
  alt: string
  width: number
  height: number
  title?: string
  meta?: string
  /** for blob: or remote images the optimiser can't fetch */
  unoptimized?: boolean
  className?: string
  /** extra content under the photo, e.g. a caption field */
  children?: React.ReactNode
}) {
  return (
    <div
      className={cn("flex flex-col bg-white", className)}
      style={{
        width: width + 16,
        padding: 8,
        paddingBottom: title || meta || children ? 12 : 28,
        boxShadow: "0 2px 12px oklch(0 0 0 / 0.18), 0 0 0 1px oklch(0 0 0 / 0.06)",
      }}
    >
      <div style={{ width, height, position: "relative", overflow: "hidden" }}>
        <Image src={src} alt={alt} fill sizes={`${width}px`} style={{ objectFit: "cover" }} draggable={false} unoptimized={unoptimized} />
      </div>
      {(title || meta) && (
        <div className="mt-2 px-1 flex flex-col gap-0.5 text-left">
          {title && <p className="font-mono text-[10px] font-semibold leading-tight text-neutral-800">{title}</p>}
          {meta && <p className="font-mono text-[9px] leading-none text-neutral-400">{meta}</p>}
        </div>
      )}
      {children}
    </div>
  )
}
