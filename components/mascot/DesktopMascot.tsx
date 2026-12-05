"use client"

import { useEffect, useRef, useState, type CSSProperties } from "react"
import Mascot, { type MascotState } from "./Mascot"

const SLEEP_AFTER_MS = 45_000
const HAPPY_MS = 1_200
const SIZE = 64

/**
 * The tutor square, sitting on the desktop. Its eyes follow the cursor,
 * a click makes it hop, and it dozes off when nobody moves for a while.
 */
export default function DesktopMascot({ style }: { style?: CSSProperties }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [state, setState] = useState<MascotState>("idle")
  const [look, setLook] = useState({ x: 0, y: 0 })
  const sleepTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const happyTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    const armSleep = () => {
      clearTimeout(sleepTimer.current)
      sleepTimer.current = setTimeout(() => setState("sleepy"), SLEEP_AFTER_MS)
    }
    const onMove = (e: PointerEvent) => {
      const el = ref.current
      if (el) {
        const r = el.getBoundingClientRect()
        const cx = r.left + r.width / 2
        const cy = r.top + r.height / 2
        setLook({
          x: (e.clientX - cx) / (window.innerWidth / 2),
          y: (e.clientY - cy) / (window.innerHeight / 2),
        })
      }
      setState((s) => (s === "sleepy" ? "idle" : s))
      armSleep()
    }
    armSleep()
    window.addEventListener("pointermove", onMove)
    return () => {
      window.removeEventListener("pointermove", onMove)
      clearTimeout(sleepTimer.current)
      clearTimeout(happyTimer.current)
    }
  }, [])

  const cheer = () => {
    clearTimeout(happyTimer.current)
    setState("happy")
    happyTimer.current = setTimeout(() => setState("idle"), HAPPY_MS)
  }

  return (
    <button
      ref={ref}
      type="button"
      onClick={cheer}
      aria-label="Tutor"
      title="hi"
      className="absolute cursor-pointer border-0 bg-transparent p-0"
      style={{ zIndex: 5, ...style }}
    >
      <Mascot state={state} size={SIZE} look={look} />
    </button>
  )
}
