"use client"

import { useRef, useState, type ClipboardEvent } from "react"
import type { ChatStatus } from "ai"
import { SquareIcon } from "lucide-react"
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input"

/** Pasted text that looks like cargo / rustc output. */
const OUTPUT = /error\[|test result:|Compiling /

/** A fence longer than any backtick run inside `text`, so the block can't end early. */
export function fenced(text: string): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length))
  const fence = "`".repeat(longest + 1)
  return `${fence}text\n${text.replace(/\s+$/, "")}\n${fence}`
}

/**
 * The message box, on AI Elements' PromptInput. Enter sends, Shift+Enter adds
 * a line. Pasted compiler or test output is held as a monospace block and sent
 * as a fenced code block. While the tutor replies, the button stops the reply.
 */
export default function TutorPrompt({
  disabled,
  status,
  placeholder,
  onSend,
  onStop,
  onTyping,
}: {
  /** Replying, or the plan card is waiting for an answer. */
  disabled: boolean
  status: ChatStatus
  placeholder: string
  onSend: (text: string) => void
  onStop: () => void
  onTyping: (typing: boolean) => void
}) {
  const [draft, setDraft] = useState("")
  const [pasted, setPasted] = useState("")
  const ref = useRef<HTMLTextAreaElement>(null)
  const replying = status === "submitted" || status === "streaming"
  const canSend = !disabled && (draft.trim() !== "" || pasted.trim() !== "")

  function send() {
    if (!canSend) return
    const text = [draft.trim(), pasted.trim() ? fenced(pasted) : ""].filter(Boolean).join("\n\n")
    onSend(text)
    setDraft("")
    setPasted("")
    onTyping(false)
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
    // maxFiles={0}: dropped files are rejected, since only text is sent.
    // PromptInput's Enter handling submits the form unless the submit button is disabled.
    <PromptInput className="r-prompt" maxFiles={0} onSubmit={() => send()}>
      {pasted && (
        <div className="r-paste self-stretch">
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
      {!pasted && (
        <span className="r-prompt-caret" aria-hidden="true">
          &gt;
        </span>
      )}
      <PromptInputTextarea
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
        onPaste={onPaste}
      />
      <PromptInputFooter>
        <span className="r-prompt-hint">↵ send · ⇧↵ new line · output is parsed as an attempt</span>
        {replying ? (
          <PromptInputSubmit
            status={status}
            type="button"
            aria-label="Stop the reply"
            title="Stop the reply"
            className="r-prompt-submit ml-auto"
            onClick={onStop}
          >
            {/* a stop icon whenever stopping is possible, not the "submitted" spinner */}
            <SquareIcon className="size-4" />
          </PromptInputSubmit>
        ) : (
          <PromptInputSubmit
            aria-label="Send"
            title="Send"
            size="sm"
            className="r-prompt-send ml-auto"
            disabled={!canSend}
          >
            send ↵
          </PromptInputSubmit>
        )}
      </PromptInputFooter>
    </PromptInput>
  )
}
