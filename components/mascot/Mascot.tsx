"use client"

import { useEffect, useId, useState, useSyncExternalStore, type CSSProperties } from "react"
import styles from "./Mascot.module.css"

export const MASCOT_STATES = [
  // tutor states
  "idle",
  "listening",
  "thinking",
  "talking",
  "happy",
  "puzzled",
  "proud",
  "sleepy",
  // more feelings (stickers, portfolio)
  "laughing",
  "love",
  "wink",
  "surprised",
  "cool",
  "sideeye",
  "nervous",
  "blush",
  "bored",
  "sad",
  "crying",
  "angry",
  "dead",
] as const

export type MascotState = (typeof MASCOT_STATES)[number]

/** x, y, width, height on a 120 × 120 body */
type Box = [number, number, number, number]

/**
 * rect: an open eye (optionally clipped to a shape)
 * up / down: a closed eye, a soft curve ◠ or ◡ (box = ends' x, y, width, depth)
 * x: a knocked-out ✕
 */
type Eye =
  | { kind: "rect"; box: Box; clip?: string }
  | { kind: "up" | "down" | "x"; box: Box }

const UNIT = 120

const rect = (x: number, y: number, w: number, h: number, clip?: string): Eye => ({ kind: "rect", box: [x, y, w, h], clip })
const SMILE: [Eye, Eye] = [{ kind: "up", box: [28, 52, 26, 12] }, { kind: "up", box: [66, 52, 26, 12] }]
const CLOSED: [Eye, Eye] = [{ kind: "down", box: [28, 54, 26, 10] }, { kind: "down", box: [66, 54, 26, 10] }]
const HEART =
  "polygon(14.3% 0, 42.9% 0, 42.9% 16.7%, 57.1% 16.7%, 57.1% 0, 85.7% 0, 85.7% 16.7%, 100% 16.7%, 100% 50%, 85.7% 50%, 85.7% 66.7%, 71.4% 66.7%, 71.4% 83.3%, 57.1% 83.3%, 57.1% 100%, 42.9% 100%, 42.9% 83.3%, 28.6% 83.3%, 28.6% 66.7%, 14.3% 66.7%, 14.3% 50%, 0 50%, 0 16.7%, 14.3% 16.7%)"

const FACES: Record<MascotState, [Eye, Eye]> = {
  idle: [rect(30, 36, 22, 48), rect(68, 36, 22, 48)],
  listening: [rect(22, 42, 22, 48), rect(60, 42, 22, 48)],
  thinking: [rect(38, 28, 22, 48), rect(76, 28, 22, 48)],
  talking: [rect(29, 37, 24, 46), rect(67, 37, 24, 46)],
  happy: SMILE,
  puzzled: [rect(30, 36, 22, 48), rect(68, 46, 22, 28)],
  proud: SMILE,
  sleepy: CLOSED,
  laughing: SMILE,
  love: [rect(21, 40, 35, 30, HEART), rect(64, 40, 35, 30, HEART)],
  wink: [rect(30, 36, 22, 48), { kind: "up", box: [66, 54, 26, 12] }],
  surprised: [rect(30, 42, 22, 22), rect(68, 42, 22, 22)],
  cool: [rect(30, 44, 22, 18), rect(68, 44, 22, 18)],
  sideeye: [rect(14, 40, 22, 44), rect(50, 40, 22, 44)],
  nervous: [rect(34, 42, 18, 32), rect(70, 42, 18, 32)],
  blush: [rect(30, 46, 22, 38), rect(68, 46, 22, 38)],
  bored: [rect(30, 60, 22, 22), rect(68, 60, 22, 22)],
  sad: [rect(32, 58, 18, 28), rect(70, 58, 18, 28)],
  crying: CLOSED,
  angry: [
    rect(28, 44, 24, 38, "polygon(0 0, 100% 34%, 100% 100%, 0 100%)"),
    rect(68, 44, 24, 38, "polygon(0 34%, 100% 0, 100% 100%, 0 100%)"),
  ],
  dead: [{ kind: "x", box: [30, 46, 24, 24] }, { kind: "x", box: [66, 46, 24, 24] }],
}

/** states where the eyes can wander toward `look` and blink on their own */
const ALIVE: MascotState[] = ["idle", "listening", "thinking", "talking"]

interface MascotProps {
  state?: MascotState
  /** body size in px */
  size?: number
  /** where the eyes look, each axis -1..1 (only while idle, listening or talking) */
  look?: { x: number; y: number }
  /** redraw the rough edge a few times a second, like hand-drawn animation */
  boil?: boolean
  /** blink on its own every few seconds (idle, listening, thinking, talking) */
  autoBlink?: boolean
  /** force the eyes shut (for a controlled blink) */
  eyesClosed?: boolean
  className?: string
  style?: CSSProperties
}

const pct = (n: number) => `${(n / UNIT) * 100}%`

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)"

function usePrefersReducedMotion() {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(REDUCED_MOTION)
      mq.addEventListener("change", onChange)
      return () => mq.removeEventListener("change", onChange)
    },
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false
  )
}

function curvePath(kind: "up" | "down" | "x", [x, y, w, h]: Box) {
  if (kind === "up") return `M${x},${y + h} Q${x + w / 2},${y - h} ${x + w},${y + h}`
  if (kind === "down") return `M${x},${y} Q${x + w / 2},${y + h * 2} ${x + w},${y}`
  return `M${x},${y} L${x + w},${y + h} M${x + w},${y} L${x},${y + h}`
}

export default function Mascot({
  state = "idle",
  size = 120,
  look,
  boil = true,
  autoBlink = true,
  eyesClosed = false,
  className,
  style,
}: MascotProps) {
  const filterId = `mascot-rough-${useId().replace(/:/g, "")}`
  const reducedMotion = usePrefersReducedMotion()
  const [seed, setSeed] = useState(3)
  const [blinking, setBlinking] = useState(false)
  const alive = ALIVE.includes(state)

  // boiling edge: cycle the noise seed
  useEffect(() => {
    if (!boil || reducedMotion) return
    const t = setInterval(() => setSeed((s) => (s % 4) + 1), 140)
    return () => clearInterval(t)
  }, [boil, reducedMotion])

  // random blinks every 3–6 s
  useEffect(() => {
    if (!alive || !autoBlink) return
    let open: ReturnType<typeof setTimeout>
    let close: ReturnType<typeof setTimeout>
    const schedule = () => {
      close = setTimeout(() => {
        setBlinking(true)
        open = setTimeout(() => {
          setBlinking(false)
          schedule()
        }, 120)
      }, 3000 + Math.random() * 3000)
    }
    schedule()
    return () => {
      clearTimeout(open)
      clearTimeout(close)
      setBlinking(false)
    }
  }, [alive, autoBlink])

  const shut = eyesClosed || (alive && blinking)
  const lookable = alive && look && state !== "thinking"
  const dx = lookable ? Math.max(-1, Math.min(1, look.x)) * 8 : 0
  const dy = lookable ? Math.max(-1, Math.min(1, look.y)) * 6 : 0

  // a shut rect eye becomes a ◡ curve across the eye's middle
  const eyes: Eye[] = FACES[state].map((eye) => {
    if (eye.kind !== "rect") return eye
    const [x, y, w, h] = eye.box
    if (shut) return { kind: "down", box: [x - 2, y + h / 2 - 5, w + 4, 10] }
    return { ...eye, box: [x + dx, y + dy, w, h] }
  })
  const curves = eyes.filter((e): e is Extract<Eye, { kind: "up" | "down" | "x" }> => e.kind !== "rect")

  return (
    <div
      className={[styles.root, className].filter(Boolean).join(" ")}
      style={{ width: size, height: size, fontSize: size * 0.34, ...style }}
      data-state={state}
    >
      <svg className={styles.defs} aria-hidden="true">
        <filter id={filterId} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency={(0.08 * UNIT) / size}
            numOctaves={4}
            seed={seed}
            result="noise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale={(6 * size) / UNIT}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </svg>

      <div className={`${styles.figure} ${styles[state]}`}>
        <div className={styles.body} style={{ filter: `url(#${filterId})` }} />

        <div className={`${styles.eyes} ${styles[`eyes-${state}`] ?? ""}`}>
          {eyes.map((eye, i) =>
            eye.kind === "rect" ? (
              <span
                key={i}
                className={styles.eye}
                style={{
                  left: pct(eye.box[0]),
                  top: pct(eye.box[1]),
                  width: pct(eye.box[2]),
                  height: pct(eye.box[3]),
                  clipPath: eye.clip,
                }}
              />
            ) : null
          )}
          {curves.length > 0 && (
            <svg className={styles.eyeLayer} viewBox={`0 0 ${UNIT} ${UNIT}`} aria-hidden="true">
              {curves.map((eye, i) => (
                <path key={i} d={curvePath(eye.kind, eye.box)} className={`${styles.stroke} ${styles.round}`} />
              ))}
            </svg>
          )}
        </div>

        <FaceExtras state={state} />
      </div>

      <AroundExtras state={state} size={size} />
    </div>
  )
}

/** things drawn on the face: they move with the body */
function FaceExtras({ state }: { state: MascotState }) {
  if (state === "cool")
    return (
      <div className={styles.glasses}>
        <span style={{ left: pct(18), top: pct(40), width: pct(38), height: pct(26) }} />
        <span style={{ left: pct(64), top: pct(40), width: pct(38), height: pct(26) }} />
        <span style={{ left: pct(54), top: pct(44), width: pct(12), height: pct(6) }} />
        <i className={styles.glint} />
      </div>
    )
  if (state === "blush")
    return (
      <>
        <span className={styles.cheek} style={{ left: pct(16), top: pct(88), width: pct(28), height: pct(8) }} />
        <span className={styles.cheek} style={{ left: pct(76), top: pct(88), width: pct(28), height: pct(8) }} />
      </>
    )
  if (state === "crying")
    return (
      <>
        <span className={styles.stream} style={{ left: pct(36), top: pct(66), width: pct(10) }} />
        <span className={`${styles.stream} ${styles.late}`} style={{ left: pct(74), top: pct(66), width: pct(10) }} />
      </>
    )
  if (state === "sad")
    return <span className={styles.tear} style={{ left: pct(36), top: pct(88), width: pct(8), height: pct(10) }} />
  return null
}

/** things around the body: question marks, z's, sparks, steam */
function AroundExtras({ state, size }: { state: MascotState; size: number }) {
  const burst = (points: number[][], cls: string) =>
    points.map(([x, y], i) => (
      <span
        key={i}
        className={`${styles.extra} ${cls}`}
        style={{ "--sx": `${x * size}px`, "--sy": `${y * size}px`, animationDelay: `${i * 0.08}s` } as CSSProperties}
      />
    ))

  switch (state) {
    case "thinking":
      return (
        <>
          <span className={`${styles.extra} ${styles.thought}`} style={{ left: "98%", top: "-4%", width: "7%", height: "7%" }} />
          <span className={`${styles.extra} ${styles.thought} ${styles.late}`} style={{ left: "110%", top: "-20%", width: "5%", height: "5%" }} />
        </>
      )
    case "puzzled":
      return <span className={`${styles.extra} ${styles.mark}`}>?</span>
    case "surprised":
      return <span className={`${styles.extra} ${styles.mark} ${styles.bang}`}>!</span>
    case "sleepy":
      return (
        <>
          <span className={`${styles.extra} ${styles.zed}`}>z</span>
          <span className={`${styles.extra} ${styles.zed} ${styles.late}`}>z</span>
        </>
      )
    case "proud":
      return burst([[-0.35, -0.15], [0.4, -0.25], [-0.2, -0.45], [0.25, -0.5]], styles.spark)
    case "laughing":
      return burst([[-0.45, -0.2], [0.45, -0.2]], styles.droplet)
    case "wink":
      return <span className={`${styles.extra} ${styles.twinkle}`} />
    case "love":
      return (
        <>
          <span className={`${styles.extra} ${styles.heart}`} style={{ left: "96%", top: "6%" }} />
          <span className={`${styles.extra} ${styles.heart} ${styles.late}`} style={{ left: "-14%", top: "22%" }} />
        </>
      )
    case "nervous":
      return <span className={`${styles.extra} ${styles.sweat}`} />
    case "angry":
      return (
        <>
          <span className={`${styles.extra} ${styles.steam}`} style={{ left: "-6%" }} />
          <span className={`${styles.extra} ${styles.steam} ${styles.late}`} style={{ left: "98%" }} />
        </>
      )
    case "crying":
      return burst([[-0.1, 0.25], [0.12, 0.25]], styles.drop)
    default:
      return null
  }
}
