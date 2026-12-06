// Client-safe (no db imports): shared by xp.ts and the ToolCard.

export type ResultKind = "check" | "exercise" | "boss"

/** "exercise passed first try", "boss passed · final hint, half XP", "check question" */
export function resultLabel(kind: ResultKind, firstTry: boolean, finalHintUsed: boolean): string {
  if (kind === "check") return "check question"
  return [`${kind} passed${firstTry ? " first try" : ""}`, finalHintUsed ? "final hint, half XP" : null]
    .filter(Boolean)
    .join(" · ")
}
