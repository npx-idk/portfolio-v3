"use client"

import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react"

/** Pasted text that looks like cargo / rustc output. */
const OUTPUT = /error\[|test result:|Compiling /

/** A fence longer than any backtick run inside `text`, so the block can't end early. */
function fenced(text: string): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length))
  const fence = "`".repeat(longest + 1)
  return `${fence}text\n${text.replace(/\s+$/, "")}\n${fence}`
}

/**
 * The message box. Enter sends, Shift+Enter adds a line. Pasted compiler or
 * test output is held as a monospace block and sent as a fenced code block.
 */
export default function Composer({
  disabled,
  placeholder,
  onSend,
  onTyping,
}: {
  disabled: boolean
  placeholder: string
  onSend: (text: string) => void
  onTyping: (typing: boolean) => void
}) {
  const [draft, setDraft] = useState("")
  const [pasted, setPasted] = useState("")
  const ref = useRef<HTMLTextAreaElement>(null)
  const canSend = !disabled && (draft.trim() !== "" || pasted.trim() !== "")

  function send() {
    if (!canSend) return
    const text = [draft.trim(), pasted.trim() ? fenced(pasted) : ""].filter(Boolean).join("\n\n")
    onSend(text)
    setDraft("")
    setPasted("")
    onTyping(false)
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    }
  }

  function onPaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const text = e.clipboardData.getData("text/plain")
    if (!OUTPUT.test(text)) return
    e.preventDefault()
    setPasted((prev) => (prev ? `${prev}\n${text}` : text))
    onTyping(true)
  }

  const lines = pasted ? pasted.replace(/\s+$/, "").split("\n").length : 0

  return (
    <form
      className="r-composer"
      onSubmit={(e) => {
        e.preventDefault()
        send()
      }}
    >
      {pasted && (
        <div className="r-paste">
          <div className="flex items-center justify-between px-3 pt-2">
            <span className="r-label">
              Pasted output · {lines} {lines === 1 ? "line" : "lines"}
            </span>
            <button
              type="button"
              className="r-label cursor-pointer hover:underline"
              onClick={() => {
                setPasted("")
                ref.current?.focus()
              }}
            >
              Remove
            </button>
          </div>
          <pre data-testid="pasted-output">{pasted}</pre>
        </div>
      )}
      <textarea
        ref={ref}
        value={draft}
        rows={1}
        disabled={disabled}
        placeholder={placeholder}
        aria-label="Message the tutor"
        onChange={(e) => {
          setDraft(e.target.value)
          onTyping(e.target.value.length > 0)
        }}
        onFocus={(e) => onTyping(e.target.value.length > 0)}
        onBlur={() => onTyping(false)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
      />
      <div className="flex items-center justify-between gap-3 px-3 pb-2.5">
        <span className="r-label hidden sm:inline">Enter to send · Shift+Enter for a new line</span>
        <button type="submit" className="r-btn ml-auto px-3 py-1.5" disabled={!canSend}>
          Send
        </button>
      </div>
    </form>
  )
}
