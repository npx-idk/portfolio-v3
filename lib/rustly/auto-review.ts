/**
 * What the chat does with ?review=1 on mount: "start" a review (asked, not yet
 * started, something is due, nothing busy or pending), "clear" the param
 * without starting, or "none".
 */
export function autoReviewAction(s: {
  autoReview: boolean
  started: boolean
  reviewDue: boolean
  busy: boolean
  pending: boolean
}): "start" | "clear" | "none" {
  if (!s.autoReview || s.started) return "none"
  return s.reviewDue && !s.busy && !s.pending ? "start" : "clear"
}
