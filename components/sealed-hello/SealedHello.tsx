"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { SpeakerHigh, SpeakerSlash, ArrowCounterClockwise, CaretDown, CaretLeft, CaretRight, CaretUp, MagnifyingGlassPlus, Microphone, Stop, X } from "@phosphor-icons/react"
import { createRoot, type Root } from "react-dom/client"
import AudioPlayer, { fmt } from "@/components/audio/AudioPlayer"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import Lightbox from "@/components/gallery/Lightbox"
import Polaroid from "@/components/gallery/Polaroid"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"
import "./sealed-hello.css"

/* What the scene reports back (see engine.js → API.snapshot) */
type Voice = { url: string; p?: number[]; dur?: number }
type Snapshot = {
  st: string
  inspecting: boolean
  faceUp: "back" | "front"
  flapOpen: boolean
  turning: boolean
  writing: boolean
  shared: boolean
  muted: boolean
  accent: string
  letterAccent: string
  lining: string
  seal: string
  stamp: string
  font: "hand" | "book" | "type"
  from: string
  to: string
  text: string
  photos: { url: string; caption: string }[]
  voices: Voice[]
}
type Engine = {
  L: { text: string }
  snapshot(): Snapshot
  linings: [string, string][]
  setText(t: string): void
  setFont(f: string): void
  setLetterAccent(hex: string): void
  setAccent(hex: string): void
  setLining(k: string): void
  setName(k: "from" | "to", v: string): void
  addPhotos(files: File[]): void
  removePhoto(i: number): void
  setCaption(i: number, c: string): void
  addVoice(f: File): Promise<void>
  voiceEl(v: Voice, removable: boolean): HTMLElement
  removeVoice(): void
  setSeal(v: string): void
  setStamp(v: string): void
  setEnvelopeControlsMinimised(m: boolean): void
  inspectEnvelope(): void
  putBack(): void
  resetView(): void
  drawLining(kind: string, cv: HTMLCanvasElement): void
  pack(): void
  seal(): Promise<string>
  backToLetter(): void
  turnOver(): void
  toggleFlap(): void
  openAgain(): void
  setMuted(m: boolean): void
  writeAnother(): void
  focusCanvas(): void
  closeFocus(): void
  openWriter(): void
  destroy(): void
}

const FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Bodoni+Moda:ital,opsz,wght@0,6..96,400..800;1,6..96,400..800&family=Homemade+Apple&family=Familjen+Grotesk:wght@500;700&family=Instrument+Sans:wght@400;500;600&family=Geist:wght@400..700&family=JetBrains+Mono:wght@400;500;600&family=Libre+Caslon+Text:ital,wght@0,400;0,700;1,400&family=Caveat:wght@400..700&family=Newsreader:opsz,wght@6..72,400..600&family=Courier+Prime&display=swap"

const SWATCHES: [string, string][] = [
  ["Cobalt", "#000ECC"],
  ["Tomato", "#E4572E"],
  ["Marigold", "#F2A900"],
  ["Forest", "#2D6A3E"],
  ["Teal", "#127A7A"],
  ["Plum", "#6B2D6B"],
  ["Rose", "#D94F7A"],
  ["Ink", "#1A1A1A"],
]
const STYLES: [Snapshot["font"], string][] = [
  ["hand", "Handwritten"],
  ["book", "Book"],
  ["type", "Typewriter"],
]

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))
function hexToHsv(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn
  let h = 0
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx]
}
function hsvToHex(h: number, s: number, v: number) {
  const f = (n: number) => {
    const k = (n + h / 60) % 6
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, "0")
  }
  return `#${f(5)}${f(3)}${f(1)}`.toUpperCase()
}

/** Any colour: saturation/brightness pad, hue slider and a hex field. Mounted fresh each time the sheet opens. */
function ColourSheetBody({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const [hsv, setHsv] = useState(() => hexToHsv(value))
  const [hexText, setHexText] = useState(value)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pad = useRef<HTMLDivElement>(null)
  const apply = (next: [number, number, number]) => {
    setHsv(next)
    const hex = hsvToHex(...next)
    setHexText(hex)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => onChange(hex), 120)
  }
  const fromPad = (e: React.PointerEvent) => {
    const r = pad.current!.getBoundingClientRect()
    apply([hsv[0], clamp01((e.clientX - r.left) / r.width), 1 - clamp01((e.clientY - r.top) / r.height)])
  }
  const hex = hsvToHex(...hsv)
  return (
    <div className="grid gap-4 px-4 pb-2">
      <div
        ref={pad}
        className="sh-pad"
        role="slider"
        aria-label="Saturation and brightness"
        aria-valuetext={hex}
        aria-valuenow={Math.round(hsv[1] * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        tabIndex={0}
        style={{ background: `linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl(${hsv[0]} 100% 50%))` }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); fromPad(e) }}
        onPointerMove={(e) => e.buttons && fromPad(e)}
        onKeyDown={(e) => {
          const st = 0.04
          if (e.key === "ArrowRight") apply([hsv[0], clamp01(hsv[1] + st), hsv[2]])
          if (e.key === "ArrowLeft") apply([hsv[0], clamp01(hsv[1] - st), hsv[2]])
          if (e.key === "ArrowUp") apply([hsv[0], hsv[1], clamp01(hsv[2] + st)])
          if (e.key === "ArrowDown") apply([hsv[0], hsv[1], clamp01(hsv[2] - st)])
        }}
      >
        <span className="sh-pad-thumb" style={{ left: `${hsv[1] * 100}%`, top: `${(1 - hsv[2]) * 100}%`, background: hex }} />
      </div>
      <input
        type="range"
        min={0}
        max={359}
        value={Math.round(hsv[0])}
        aria-label="Hue"
        className="sh-hue"
        onChange={(e) => apply([+e.target.value, hsv[1], hsv[2]])}
      />
      <div className="flex items-center gap-3">
        <span className="size-10 shrink-0 border border-border" style={{ background: hex }} aria-hidden="true" />
        <Label htmlFor="hexIn" className="font-mono text-xs text-muted-foreground">Hex</Label>
        <Input
          id="hexIn"
          value={hexText}
          maxLength={7}
          className="font-mono uppercase"
          onChange={(e) => {
            const t = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`
            setHexText(t.toUpperCase())
            if (/^#[0-9a-fA-F]{6}$/.test(t)) apply(hexToHsv(t))
          }}
        />
      </div>
    </div>
  )
}

/** One colour picker: preset swatches as a toggle group, plus "any colour" in a bottom sheet. */
function ColourPicker({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (hex: string) => void }) {
  const preset = SWATCHES.some(([, c]) => c === value)
  const [open, setOpen] = useState(false)
  return (
    <div>
      <Label id={`${id}-label`} className="sh-label">{label}</Label>
      <div className="flex flex-wrap items-center gap-1.5">
        <ToggleGroup
          id={id}
          type="single"
          spacing={1.5}
          value={preset ? value : ""}
          onValueChange={(v) => v && onChange(v)}
          aria-labelledby={`${id}-label`}
          className="flex-wrap"
        >
          {SWATCHES.map(([name, c]) => (
            <ToggleGroupItem
              key={c}
              value={c}
              data-c={c}
              aria-label={name}
              className="sh-swatch"
              style={{ "--c": c } as React.CSSProperties}
            />
          ))}
        </ToggleGroup>
        <button
          type="button"
          className={cn("sh-swatch sh-any", !preset && "is-on")}
          style={!preset ? ({ "--c": value } as React.CSSProperties) : undefined}
          aria-label={`Any ${label.toLowerCase()}`}
          aria-haspopup="dialog"
          data-any={id}
          onClick={() => setOpen(true)}
        />
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="sh-sheet-bottom z-[120]" overlayClassName="z-[120]">
          <SheetHeader>
            <SheetTitle className="font-mono">{label}</SheetTitle>
            <SheetDescription className="font-mono">Pick any colour. The letter changes as you go.</SheetDescription>
          </SheetHeader>
          {open && <ColourSheetBody value={value} onChange={onChange} />}
          <SheetFooter>
            <Button size="lg" onClick={() => setOpen(false)}>Done</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  )
}

/** A voice note in the portfolio's music player. */
function VoicePlayer({ voice, onRemove }: { voice: Voice; onRemove?: () => void }) {
  return (
    <AudioPlayer
      className="sh-player"
      tracks={[{ name: "Voice note", artist: onRemove ? "Pinned to your letter" : "Pinned to the letter", file: voice.url }]}
      durationHint={voice.dur}
      trailing={
        onRemove && (
          <Button variant="secondary" size="icon-sm" aria-label="Remove voice note" onClick={onRemove}>
            <X weight="bold" />
          </Button>
        )
      }
    />
  )
}

/** Record a voice note with the microphone. Stops by itself at three minutes. */
function Recorder({ disabled, onDone, onError }: { disabled: boolean; onDone: (f: File) => void; onError: (m: string) => void }) {
  const [secs, setSecs] = useState<number | null>(null)
  const rec = useRef<MediaRecorder | null>(null)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const cancelled = useRef(false)
  const MAX = 180

  const stopTracks = () => rec.current?.stream.getTracks().forEach((t) => t.stop())
  useEffect(() => () => {
    cancelled.current = true
    if (rec.current?.state === "recording") rec.current.stop()
    stopTracks()
    if (timer.current) clearInterval(timer.current)
  }, [])

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      onError("Recording isn't supported in this browser. Add an audio file instead.")
      return
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch {
      onError("Microphone access was blocked. Allow it in your browser's site settings, or add an audio file instead.")
      return
    }
    const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t))
    const r = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 48000 } : undefined)
    const chunks: Blob[] = []
    cancelled.current = false
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop())
      if (timer.current) clearInterval(timer.current)
      setSecs(null)
      if (cancelled.current || !chunks.length) return
      const mime = (r.mimeType || type || "audio/webm").split(";")[0]
      const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm"
      onDone(new File(chunks, `voice-note.${ext}`, { type: mime }))
    }
    rec.current = r
    r.start(250)
    setSecs(0)
    const t0 = Date.now()
    timer.current = setInterval(() => {
      const s = Math.floor((Date.now() - t0) / 1000)
      setSecs(s)
      if (s >= MAX && r.state === "recording") r.stop()
    }, 250)
  }

  if (secs === null)
    return (
      <Button variant="outline" size="lg" id="recBtn" disabled={disabled} onClick={start}>
        <Microphone weight="bold" /> Record
      </Button>
    )
  return (
    <div className="flex items-center gap-2" role="status" aria-live="polite">
      <Button size="lg" id="recStop" onClick={() => rec.current?.stop()}>
        <Stop weight="fill" /> Stop · {fmt(secs)}
      </Button>
      <Button variant="ghost" size="lg" onClick={() => { cancelled.current = true; rec.current?.stop() }}>Cancel</Button>
      <span className="sh-rec-dot" aria-hidden="true" />
      <span className="font-mono text-xs text-muted-foreground">Recording · up to {fmt(MAX)}</span>
    </div>
  )
}

/** A sideways-scrolling row with fades and arrows showing when there is more to either side. */
function PhotoStrip({ children }: { children: React.ReactNode }) {
  const row = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState({ left: false, right: false })
  const measure = useCallback(() => {
    const el = row.current
    if (!el) return
    setMore({ left: el.scrollLeft > 8, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 8 })
  }, [])
  useEffect(() => {
    measure()
    const el = row.current
    if (!el) return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [measure, children])
  const step = (dir: number) => row.current?.scrollBy({ left: dir * 170, behavior: "smooth" })
  return (
    <div className={cn("sh-strip", more.left && "more-left", more.right && "more-right")}>
      <div ref={row} className="sh-polaroids" onScroll={measure}>
        {children}
      </div>
      {more.left && (
        <Button variant="outline" size="icon-sm" className="sh-strip-btn left" aria-label="Show earlier photos" onClick={() => step(-1)}>
          <CaretLeft weight="bold" />
        </Button>
      )}
      {more.right && (
        <Button variant="outline" size="icon-sm" className="sh-strip-btn right" aria-label="Show more photos" onClick={() => step(1)}>
          <CaretRight weight="bold" />
        </Button>
      )}
    </div>
  )
}

const SEAL_EMOJI = ["💌", "❤️", "✨", "🌙", "🌸", "🔥", "🍀", "☕", "🎧", "🐱", "🌊", "⭐"]
/** The first emoji in what was typed, or "" if there isn't one. */
function firstEmoji(t: string) {
  const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(t)].map((g) => g.segment) : [...t]
  return seg.find((g) => /\p{Extended_Pictographic}/u.test(g) && g.length <= 16) ?? ""
}
function HeronMark() {
  return (
    <svg viewBox="0 0 100 100" width="20" height="20" aria-hidden="true">
      <path d="M30 52C38 40 62 38 72 50C80 60 70 72 54 72C42 72 32 64 30 52Z" fill="currentColor" />
      <path d="M38 50C30 40 40 30 34 20C31 14 36 9 42 11M50 72L48 96M57 72L59 96" stroke="currentColor" strokeWidth="5" fill="none" strokeLinecap="round" />
    </svg>
  )
}
/** Preset emoji as toggles, plus a field for any emoji. */
function EmojiChoice({ id, label, value, presets, extra, onChange }: { id: string; label: string; value: string; presets: [string, React.ReactNode, string][]; extra?: React.ReactNode; onChange: (v: string) => void }) {
  const [typed, setTyped] = useState("")
  const known = presets.some(([v]) => v === value)
  return (
    <div>
      <Label id={`${id}-label`} className="sh-label">{label}</Label>
      <ToggleGroup id={id} type="single" spacing={1} value={known ? value : ""} onValueChange={(v) => v && onChange(v)} aria-labelledby={`${id}-label`} className="flex-wrap">
        {presets.map(([v, face, name]) => (
          <ToggleGroupItem key={v} value={v} aria-label={name} className="sh-emoji">{face}</ToggleGroupItem>
        ))}
      </ToggleGroup>
      <div className="mt-2 flex items-center gap-2">
        {extra}
        <Input
          aria-label={`Any emoji for the ${label.toLowerCase()}`}
          placeholder="Any emoji"
          className={cn("sh-emoji-in", !known && value !== "heron" && "is-on")}
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value)
            const em = firstEmoji(e.target.value)
            if (em) onChange(id === "stampPick" ? `emoji:${em}` : em)
          }}
        />
      </div>
    </div>
  )
}

function LiningTile({ engine, kind, palette }: { engine: Engine; kind: string; palette: string }) {
  const cv = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (cv.current) engine.drawLining(kind, cv.current)
  }, [engine, kind, palette])
  return <canvas ref={cv} width={112} height={72} aria-hidden="true" />
}

function MinimiseButton({ open }: { open: boolean }) {
  return (
    <CollapsibleTrigger asChild>
      <Button variant="ghost" size="sm" className="sh-min" aria-label={open ? "Minimise controls" : "Show controls"}>
        {open ? <CaretUp weight="bold" /> : <CaretDown weight="bold" />}
        {open ? "Minimise" : "Controls"}
      </Button>
    </CollapsibleTrigger>
  )
}

export default function SealedHello({ letterId, standalone = false }: { letterId?: string; standalone?: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [engine, setEngine] = useState<Engine | null>(null)
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [text, setText] = useState("")
  const [letterOpen, setLetterOpen] = useState(true)
  const [envOpen, setEnvOpen] = useState(true)
  const [packErr, setPackErr] = useState("")
  const [envErr, setEnvErr] = useState("")
  const [sealing, setSealing] = useState(false)
  const [shareUrl, setShareUrl] = useState("")
  const [copied, setCopied] = useState("")
  const [gone, setGone] = useState<"" | "gone" | "offline">("")
  const [photoIdx, setPhotoIdx] = useState<number | null>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const photoIn = useRef<HTMLInputElement>(null)
  const voiceIn = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let alive = true
    let api: Engine | null = null
    const voiceRoots: Root[] = []
    import("./engine").then(({ startEngine }) => {
      if (!alive || !rootRef.current) return
      api = startEngine(
        rootRef.current,
        {
          onChange: () => api && setSnap(api.snapshot()),
          onWrite: () => {
            if (!api) return
            setText(api.L.text)
            setSnap(api.snapshot())
          },
          onGone: (offline: boolean) => setGone(offline ? "offline" : "gone"),
          onPhoto: (i: number) => setPhotoIdx(i),
          renderVoice: (el: HTMLElement, v: Voice) => {
            const root = createRoot(el)
            root.render(<VoicePlayer voice={v} />)
            voiceRoots.push(root)
          },
          onWriteOwn: () => {
            window.location.href = "/sealed-hello"
          },
        },
        { letterId }
      ) as unknown as Engine
      setEngine(api)
      setSnap(api.snapshot())
    })
    return () => {
      alive = false
      voiceRoots.forEach((r) => setTimeout(() => r.unmount(), 0))
      api?.destroy()
      setEngine(null)
    }
  }, [letterId])

  // centre the envelope when its controls are minimised
  useEffect(() => {
    engine?.setEnvelopeControlsMinimised(!envOpen)
  }, [engine, envOpen])

  // grow the paper with the writing
  useEffect(() => {
    const t = textRef.current
    if (!t) return
    t.style.height = "auto"
    t.style.height = `${t.scrollHeight}px`
  }, [text, snap?.writing, snap?.font])

  const writing = !!snap?.writing
  const dressing = snap?.st === "dress" && !sealing
  const recipient = !!letterId
  const words = (text.trim().match(/\S+/g) || []).length

  const pack = useCallback(() => {
    if (!engine) return
    setPackErr("")
    engine.setText(text)
    try {
      engine.pack()
    } catch (e) {
      setPackErr((e as Error).message)
    }
  }, [engine, text])

  const seal = useCallback(async () => {
    if (!engine) return
    setEnvErr("")
    setSealing(true)
    try {
      const url = await engine.seal()
      setShareUrl(url)
    } catch (e) {
      setEnvErr((e as Error).message)
    } finally {
      setSealing(false)
    }
  }, [engine])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied("Link copied.")
    } catch {
      setCopied("Select the link and copy it.")
    }
  }

  return (
    <div ref={rootRef} className="sh-root">
      <link rel="stylesheet" href={FONTS_HREF} precedence="default" />
      <canvas id="c" tabIndex={0} aria-label="A sealed envelope. Peel the seal, lift the flap and pull out the letter. Press Enter to do the next step." />
      {standalone && <div className="brand">Sealed Hello</div>}

      {/* top bar */}
      <div className="sh-ctrl">
        <Button
          variant="outline"
          size="icon-lg"
          aria-pressed={!snap?.muted}
          aria-label={snap?.muted ? "Turn sound on" : "Turn sound off"}
          title={snap?.muted ? "Sound off" : "Sound on"}
          onClick={() => engine?.setMuted(!snap?.muted)}
        >
          {snap?.muted ? <SpeakerSlash weight="bold" /> : <SpeakerHigh weight="bold" />}
        </Button>
        {(snap?.st === "sealed" || snap?.st === "desk" || snap?.st === "dress") && (
          <Button variant="outline" size="lg" id="lookBtn" disabled={snap.turning} onClick={() => engine?.inspectEnvelope()}>
            <MagnifyingGlassPlus weight="bold" /> Look closer
          </Button>
        )}
        {!recipient && !writing && !dressing && snap?.st !== "busy" && !snap?.inspecting && (
          <>
            <Button variant="outline" size="lg" id="again" onClick={() => engine?.openAgain()}>Open again</Button>
            <Button size="lg" id="writeBtn" onClick={() => engine?.openWriter()}>Write</Button>
          </>
        )}
        {recipient && (
          <Button size="lg" id="ownBtn" onClick={() => (window.location.href = "/sealed-hello")}>Write your own</Button>
        )}
      </div>

      {/* step 1: the letter, with its controls on the sheet */}
      {writing && engine && snap && (
        <section className="ov on sh-composer" id="write" aria-label="Write a letter">
          <Collapsible open={letterOpen} onOpenChange={setLetterOpen} asChild>
            <div className="sheet sh-sheet">
              <div className="sh-head">
                <h2>Your letter</h2>
                <MinimiseButton open={letterOpen} />
              </div>
              <CollapsibleContent className="sh-controls">
                <div>
                  <Label id="style-label" className="sh-label">Style</Label>
                  <ToggleGroup
                    id="fontSeg"
                    type="single"
                    variant="outline"
                    spacing={0}
                    value={snap.font}
                    onValueChange={(v) => v && engine.setFont(v)}
                    aria-labelledby="style-label"
                  >
                    {STYLES.map(([f, name]) => (
                      <ToggleGroupItem key={f} value={f} data-f={f} className="sh-seg">{name}</ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </div>
                <ColourPicker id="lswatches" label="Letter colour" value={snap.letterAccent} onChange={(c) => engine.setLetterAccent(c)} />
              </CollapsibleContent>

              <div className={`paper f-${snap.font}`} id="paper">
                <textarea
                  id="txt"
                  ref={textRef}
                  aria-label="Your letter"
                  spellCheck
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value)
                    engine.setText(e.target.value)
                  }}
                />
              </div>

              <CollapsibleContent className="sh-controls">
                <div>
                  <Label className="sh-label">Attachments</Label>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="lg" id="addPh" disabled={snap.photos.length >= 3} onClick={() => photoIn.current?.click()}>
                      {snap.photos.length >= 3 ? "3 photos max" : "+ Photos"}
                    </Button>
                    <Button variant="outline" size="lg" id="addVo" disabled={snap.voices.length >= 1} onClick={() => voiceIn.current?.click()}>
                      {snap.voices.length >= 1 ? "1 voice note max" : "+ Audio file"}
                    </Button>
                    <Recorder
                      disabled={snap.voices.length >= 1}
                      onError={setPackErr}
                      onDone={async (f) => {
                        setPackErr("")
                        try {
                          await engine.addVoice(f)
                        } catch (err) {
                          setPackErr((err as Error).message)
                        }
                      }}
                    />
                    <input ref={photoIn} type="file" accept="image/*" multiple hidden onChange={(e) => { engine.addPhotos([...(e.target.files || [])]); e.target.value = "" }} />
                    <input
                      ref={voiceIn}
                      type="file"
                      accept="audio/*"
                      hidden
                      onChange={async (e) => {
                        const f = e.target.files?.[0]
                        e.target.value = ""
                        if (!f) return
                        try {
                          await engine.addVoice(f)
                        } catch (err) {
                          setPackErr((err as Error).message)
                        }
                      }}
                    />
                  </div>
                  <p className="note">Up to 3 photos and one voice note (record up to 3 minutes, or add a file up to 3 MB), pinned to the letter. Anyone with the link can see them.</p>
                  <div className="att" id="att">
                    {snap.photos.length > 0 && (
                      <PhotoStrip>
                        {snap.photos.map((ph, i) => (
                          <div className="relative" key={ph.url}>
                            <button type="button" className="block" aria-label={`View photo ${i + 1}`} onClick={() => setPhotoIdx(i)}>
                              <Polaroid src={ph.url} alt={ph.caption || `Photo ${i + 1}`} width={132} height={156} unoptimized />
                            </button>
                            <Input placeholder="Add a caption" aria-label={`Caption for photo ${i + 1}`} defaultValue={ph.caption} maxLength={120} className="sh-caption" onChange={(e) => engine.setCaption(i, e.target.value)} />
                            <Button variant="secondary" size="icon-sm" className="sh-x" aria-label={`Remove photo ${i + 1}`} onClick={() => engine.removePhoto(i)}>
                              <X weight="bold" />
                            </Button>
                          </div>
                        ))}
                      </PhotoStrip>
                    )}
                    {snap.voices.map((v) => (
                      <VoicePlayer key={v.url} voice={v} onRemove={() => engine.removeVoice()} />
                    ))}
                  </div>
                </div>
              </CollapsibleContent>

              <div className="sh-foot">
                <p className="note" id="wc">{words} words</p>
                <div className="flex flex-col items-end gap-1.5">
                  <Button size="lg" id="packBtn" onClick={pack}>Put it in the envelope</Button>
                  {packErr && <p className="note sh-err" id="packErr" role="alert">{packErr}</p>}
                </div>
              </div>
            </div>
          </Collapsible>
        </section>
      )}

      {/* step 2: the envelope */}
      {engine && snap && (
        <Collapsible open={envOpen} onOpenChange={setEnvOpen} asChild>
          <aside className="envp sh-envp" id="envPanel" aria-label="Your envelope" hidden={!dressing}>
            <div className="sh-head">
              <h2>The envelope</h2>
              <MinimiseButton open={envOpen} />
            </div>
            <CollapsibleContent className="sh-controls">
              <p className="sub">Your letter is inside. Tap the flap to open or close it, tap the envelope to turn it over.</p>
              <div className="grid gap-4">
              <ColourPicker id="swatches" label="Envelope colour" value={snap.accent} onChange={(c) => engine.setAccent(c)} />
              <div>
                <Label id="lining-label" className="sh-label">Lining</Label>
                <ToggleGroup
                  id="linings"
                  type="single"
                  spacing={1.5}
                  value={snap.lining}
                  onValueChange={(v) => v && engine.setLining(v)}
                  aria-labelledby="lining-label"
                  className="flex-wrap"
                >
                  {engine.linings.map(([k, name]) => (
                    <ToggleGroupItem key={k} value={k} data-l={k} aria-label={name} className="sh-lining">
                      <LiningTile engine={engine} kind={k} palette={snap.accent} />
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              </div>
              <div className="grid gap-4">
              <EmojiChoice
                id="sealPick"
                label="Seal"
                value={snap.seal}
                presets={[["heron", <HeronMark key="h" />, "Heron"], ...SEAL_EMOJI.map((e): [string, React.ReactNode, string] => [e, e, e])]}
                onChange={(v) => engine.setSeal(v)}
              />
              <EmojiChoice
                id="stampPick"
                label="Stamp"
                value={snap.stamp}
                presets={[
                  ["heron", <HeronMark key="h" />, "Heron"],
                  ...(snap.seal !== "heron" ? [["seal", snap.seal, "Same as the seal"] as [string, React.ReactNode, string]] : []),
                  ...snap.photos.map((ph, i): [string, React.ReactNode, string] => [
                    `photo:${i}`,
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={ph.url} src={ph.url} alt="" className="size-full object-cover" />,
                    `Photo ${i + 1}`,
                  ]),
                ]}
                onChange={(v) => engine.setStamp(v)}
              />
              <div className="grid grid-cols-2 gap-2.5">
                <div className="grid gap-1.5">
                  <Label htmlFor="fromIn" className="sh-label">From</Label>
                  <Input id="fromIn" className="sh-name" maxLength={40} placeholder="Your name or a nickname" autoComplete="off" value={snap.from} onChange={(e) => engine.setName("from", e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="toIn" className="sh-label">To</Label>
                  <Input id="toIn" className="sh-name" maxLength={40} placeholder="Who it's for" autoComplete="off" value={snap.to} onChange={(e) => engine.setName("to", e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" size="lg" id="envTurn" disabled={snap.turning || !dressing} onClick={() => engine.turnOver()}>
                  {snap.faceUp === "front" ? "Turn back" : "Turn over"}
                </Button>
                <Button variant="outline" size="lg" id="envFlap" disabled={snap.turning || !dressing} onClick={() => engine.toggleFlap()}>
                  {snap.flapOpen ? "Close flap" : "Open flap"}
                </Button>
              </div>
              </div>
            </CollapsibleContent>
            <div className="sh-foot flex-wrap">
              <Button variant="link" size="lg" id="envBack" className="px-0" onClick={() => engine.backToLetter()}>Back to the letter</Button>
              <div className="flex items-center gap-3 min-w-0">
                {envErr && <p className="note sh-err m-0 text-right" id="envErr" role="alert">{envErr}</p>}
                <Button size="lg" id="envSeal" disabled={sealing} onClick={seal}>{sealing ? "Sealing…" : envErr ? "Try again" : "Seal it"}</Button>
              </div>
            </div>
          </aside>
        </Collapsible>
      )}

      {/* scene-owned overlays (the scene fills these) */}
      <div className="peekbar" id="peekbar" hidden>
        <span>Tap something to take it out</span>
        <button id="takeAll">Take everything out</button>
        <button id="putDown">Put it down</button>
      </div>
      <section className="ov read" id="read" aria-label="Your letter">
        <div className="sheet" id="readSheet" />
      </section>

      {/* step 3: the link */}
      {shareUrl && (
        <section className="ov on" id="shareOv" aria-label="Your link">
          <div className="sheet sh-small">
            <h2>Sealed. Here&apos;s your link.</h2>
            <p className="sub">Send it to anyone. It opens for 30 days.</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Input id="shareUrl" readOnly aria-label="Link to your letter" value={shareUrl} className="sh-url" onFocus={(e) => e.target.select()} />
              <Button size="lg" id="copyLink" onClick={copy}>Copy link</Button>
              {typeof navigator !== "undefined" && "share" in navigator && (
                <Button variant="outline" size="lg" onClick={() => navigator.share({ title: "A letter for you", url: shareUrl }).catch(() => {})}>Share</Button>
              )}
            </div>
            <p className="note" role="status">{copied}</p>
            <div className="sh-foot">
              <Button variant="outline" size="lg" id="openSelf" onClick={() => { setShareUrl(""); setCopied(""); engine?.focusCanvas() }}>Open it yourself</Button>
              <Button variant="outline" size="lg" id="writeAnother" onClick={() => { setShareUrl(""); setCopied(""); engine?.writeAnother() }}>Write another</Button>
            </div>
          </div>
        </section>
      )}

      {gone && (
        <section className="ov on" id="goneOv" aria-label="Letter not found">
          <div className="sheet sh-small text-center">
            <h2>{gone === "offline" ? "Couldn't open this letter right now." : "This letter has expired or the link is wrong."}</h2>
            <p className="sub">{gone === "offline" ? "Check your connection and reload the page." : "Letters open for 30 days after they're sealed."}</p>
            <div className="sh-foot justify-center">
              <Button size="lg" id="goneWrite" onClick={() => (window.location.href = "/sealed-hello")}>Write your own</Button>
            </div>
          </div>
        </section>
      )}

      {photoIdx !== null && snap && snap.photos[photoIdx] && (
        <Lightbox
          className="fixed z-30"
          unoptimized
          items={snap.photos.map((p, i) => ({ src: p.url, title: p.caption || `Photo ${i + 1}`, meta: "Pinned to the letter", w: 800, h: 1000 }))}
          index={photoIdx}
          onIndex={setPhotoIdx}
          onClose={() => {
            setPhotoIdx(null)
            engine?.closeFocus()
          }}
        />
      )}

      {snap?.inspecting && (
        <div className="sh-inspect" role="region" aria-label="Looking closer">
          <p className="note">Drag to turn it · scroll or pinch to zoom · shift-drag or two fingers to move · double-tap to reset · tap outside to put it back</p>
          <div className="flex gap-2">
            <Button variant="outline" size="lg" onClick={() => engine?.resetView()}>
              <ArrowCounterClockwise weight="bold" /> Reset
            </Button>
            <Button size="lg" id="putBack" onClick={() => engine?.putBack()}>Put it back</Button>
          </div>
        </div>
      )}

      <p className="hint" id="hint">Getting your letter ready</p>
      <div className="load" id="load">Getting your letter ready</div>
    </div>
  )
}
