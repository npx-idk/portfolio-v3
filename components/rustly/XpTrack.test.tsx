import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import XpTrack from "./XpTrack"

describe("XpTrack", () => {
  it("is a meter from the level floor to the next level", () => {
    const html = renderToStaticMarkup(<XpTrack total={170} level={{ name: "Cargo Cadet", floor: 100, next: 240 }} />)
    expect(html).toContain('class="r-xp-track"')
    expect(html).toContain('role="meter"')
    expect(html).toContain('aria-label="Cargo Cadet XP"')
    expect(html).toContain('aria-valuenow="170"')
    expect(html).toContain('aria-valuemin="100"')
    expect(html).toContain('aria-valuemax="240"')
    expect(html).toContain("width:50%")
  })
  it("is full at max level", () => {
    const html = renderToStaticMarkup(<XpTrack total={3000} level={{ name: "Ferris Knight", floor: 2430, next: null }} />)
    expect(html).toContain("width:100%")
    expect(html).toContain('aria-valuemax="3000"')
  })
})
