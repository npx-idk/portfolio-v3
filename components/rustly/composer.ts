/** The composer's placeholder: a pending card first, then a reply in progress, then plan or no plan. */
export function composerPlaceholder({
  pending,
  busy,
  hasPlan,
}: {
  pending: boolean
  busy: boolean
  hasPlan: boolean
}): string {
  if (pending) return "Answer the card above first"
  if (busy) return "The tutor is replying…"
  return hasPlan ? "ask the tutor, or paste cargo test output…" : "Say hello to start planning"
}
