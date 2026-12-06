import { describe, expect, it } from "vitest"
import { autoReviewAction } from "./auto-review"

const base = { autoReview: true, started: false, reviewDue: true, busy: false, pending: false }

describe("autoReviewAction", () => {
  it("starts a review once when asked, due, and nothing is busy or pending", () => {
    expect(autoReviewAction(base)).toBe("start")
    expect(autoReviewAction({ ...base, started: true })).toBe("none")
  })
  it("does nothing without ?review=1", () => {
    expect(autoReviewAction({ ...base, autoReview: false })).toBe("none")
  })
  it("only clears the param when nothing is due, or the chat is busy or has a pending card", () => {
    expect(autoReviewAction({ ...base, reviewDue: false })).toBe("clear")
    expect(autoReviewAction({ ...base, busy: true })).toBe("clear")
    expect(autoReviewAction({ ...base, pending: true })).toBe("clear")
  })
})
