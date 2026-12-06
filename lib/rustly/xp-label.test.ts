import { describe, expect, it } from "vitest"
import { resultLabel } from "./xp-label"

describe("resultLabel", () => {
  it("one wording for the ToolCard and the xp_event reason", () => {
    expect(resultLabel("exercise", true, false)).toBe("exercise passed first try")
    expect(resultLabel("exercise", false, false)).toBe("exercise passed")
    expect(resultLabel("boss", true, true)).toBe("boss passed first try · final hint, half XP")
    expect(resultLabel("check", true, false)).toBe("check question")
  })
})
