import { describe, expect, it } from "vitest"
import { computeStreak } from "./streak"

/** n consecutive UTC days starting at start ("2026-11-01"). */
function run(start: string, n: number): string[] {
  const t = Date.parse(`${start}T00:00:00Z`)
  return Array.from({ length: n }, (_, i) => new Date(t + i * 86_400_000).toISOString().slice(0, 10))
}

describe("computeStreak", () => {
  it("is all zeros with no pass days", () => {
    expect(computeStreak([], "2026-12-06")).toEqual({ current: 0, best: 0, freezes: 0, usedFreezeOn: [] })
  })

  it("counts 3 straight days through today", () => {
    expect(computeStreak(["2026-12-04", "2026-12-05", "2026-12-06"], "2026-12-06")).toEqual({
      current: 3,
      best: 3,
      freezes: 0,
      usedFreezeOn: [],
    })
  })

  it("still counts a streak whose last day is yesterday (today isn't over)", () => {
    expect(computeStreak(["2026-12-03", "2026-12-04", "2026-12-05"], "2026-12-06")).toMatchObject({
      current: 3,
      best: 3,
    })
  })

  it("current is 0 when the last pass was before yesterday", () => {
    expect(computeStreak(["2026-12-02", "2026-12-03", "2026-12-04"], "2026-12-06")).toMatchObject({
      current: 0,
      best: 3,
    })
  })

  it("ignores duplicate and unsorted days", () => {
    expect(computeStreak(["2026-12-06", "2026-12-05", "2026-12-05", "2026-12-04"], "2026-12-06")).toMatchObject({
      current: 3,
    })
  })

  it("earns a freeze after 7 straight days and spends it on a one-day gap", () => {
    // Nov 1..7, miss Nov 8, then Nov 9 and 10.
    const days = [...run("2026-11-01", 7), "2026-11-09", "2026-11-10"]
    expect(computeStreak(days, "2026-11-10")).toEqual({
      current: 9,
      best: 9,
      freezes: 0,
      usedFreezeOn: ["2026-11-08"],
    })
  })

  it("stays live the day after a missed day while a freeze can still save it, without spending it", () => {
    const days = run("2026-11-01", 7) // last pass Nov 7, Nov 8 missed, today Nov 9
    expect(computeStreak(days, "2026-11-09")).toEqual({ current: 7, best: 7, freezes: 1, usedFreezeOn: [] })
    expect(computeStreak(run("2026-11-01", 6), "2026-11-08")).toMatchObject({ current: 0 })
    expect(computeStreak(days, "2026-11-10")).toMatchObject({ current: 0 })
  })

  it("UTC boundary plus a freeze: 23:59 and 00:01 are consecutive, and a later missed day is bridged", () => {
    const utc = (iso: string) => new Date(iso).toISOString().slice(0, 10)
    // Nov 1..6, then Nov 6 23:59 and Nov 7 00:01 (7 days -> a freeze), miss Nov 8, pass Nov 9 00:01.
    const days = [...run("2026-11-01", 5), utc("2026-11-06T23:59:00Z"), utc("2026-11-07T00:01:00Z"), utc("2026-11-09T00:01:00Z")]
    expect(computeStreak(days, "2026-11-09")).toEqual({ current: 8, best: 8, freezes: 0, usedFreezeOn: ["2026-11-08"] })
  })

  it("resets on a one-day gap without a freeze", () => {
    const days = [...run("2026-11-01", 6), "2026-11-08", "2026-11-09"]
    expect(computeStreak(days, "2026-11-09")).toEqual({ current: 2, best: 6, freezes: 0, usedFreezeOn: [] })
  })

  it("resets on a gap of two or more days even with a freeze", () => {
    const days = [...run("2026-11-01", 7), "2026-11-10"]
    expect(computeStreak(days, "2026-11-10")).toMatchObject({ current: 1, best: 7, usedFreezeOn: [] })
  })

  it("holds at most 2 freezes", () => {
    expect(computeStreak(run("2026-11-01", 21), "2026-11-21")).toMatchObject({ current: 21, freezes: 2 })
    expect(computeStreak(run("2026-11-01", 14), "2026-11-14")).toMatchObject({ freezes: 2 })
    expect(computeStreak(run("2026-11-01", 13), "2026-11-13")).toMatchObject({ freezes: 1 })
  })

  it("counts days in UTC: a pass late on one day and early the next are consecutive", () => {
    const late = new Date("2026-12-05T23:59:00Z").toISOString().slice(0, 10)
    const early = new Date("2026-12-06T00:01:00Z").toISOString().slice(0, 10)
    expect(computeStreak([late, early], "2026-12-06")).toMatchObject({ current: 2 })
  })
})
