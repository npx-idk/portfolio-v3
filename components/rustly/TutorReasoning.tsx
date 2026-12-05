"use client"

import { useState, type ReactNode } from "react"
import { Reasoning, ReasoningContent, ReasoningTrigger } from "@/components/ai-elements/reasoning"
import { Shimmer } from "@/components/ai-elements/shimmer"
import type { TutorUIMessage } from "@/lib/rustly/tutor/agent"

type ReasoningPart = Extract<TutorUIMessage["parts"][number], { type: "reasoning" }>

/**
 * Gemini's thought summary, folded behind "Thinking". `children` is the
 * rendered text (the tutor's safe markdown). Empty reasoning shows nothing.
 */
export default function TutorReasoning({ part, children }: { part: ReasoningPart; children: ReactNode }) {
  const streaming = part.state === "streaming"
  // Captured once: Reasoning folds itself after streaming only when it opened
  // by default, so this must not flip to false when the stream ends.
  const [openAtStart] = useState(streaming)
  if (!part.text.trim()) return null
  return (
    // Open while it streams, then folds; reasoning from earlier turns starts folded.
    <Reasoning isStreaming={streaming} defaultOpen={openAtStart} className="r-reasoning mb-0">
      <ReasoningTrigger
        getThinkingMessage={(isStreaming, duration) =>
          isStreaming ? (
            <Shimmer as="span" className="r-label r-shimmer" duration={1.6}>
              Thinking…
            </Shimmer>
          ) : (
            <span className="r-label">Thinking{duration ? ` · ${duration} s` : ""}</span>
          )
        }
      />
      <ReasoningContent className="r-reasoning-body">{children}</ReasoningContent>
    </Reasoning>
  )
}
