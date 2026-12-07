import { describe, expect, it } from "vitest"
import { readmeBody } from "./ExerciseCard"

describe("readmeBody", () => {
  it("strips a leading H1 that matches the title (trimmed, any case)", () => {
    expect(readmeBody("  # longest WORD  \n\nReturn it.", "Longest word ")).toBe("Return it.")
  })
  it("keeps an H1 that differs, and a README without one", () => {
    expect(readmeBody("# Other\n\nText", "Moves")).toBe("# Other\n\nText")
    expect(readmeBody("Text only", "Moves")).toBe("Text only")
  })
})
