import { afterEach, describe, expect, it } from "vitest"
import { createTestDb } from "./db/client"
import { settings, spendEvent, user } from "./db/schema"
import {
  CAP_MESSAGE,
  costUsd,
  dailyCap,
  overCap,
  recordSpend,
  spentToday,
} from "./spend"

const SONNET = "anthropic/claude-sonnet-5-5"
const NOW = new Date("2026-12-05T12:00:00Z")

async function setup() {
  const db = await createTestDb()
  await db.insert(user).values({ id: "u1", name: "T", email: "t@example.com" })
  return db
}

afterEach(() => {
  delete process.env.RUSTLY_DAILY_CAP_USD
})

describe("costUsd", () => {
  it("prefers gateway cost", () => {
    expect(costUsd(SONNET, { inputTokens: 1_000_000 }, 0.0123)).toBe(0.0123)
  })
  it("prices from the table otherwise", () => {
    const c = costUsd(SONNET, {
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
      cachedInputTokens: 1_000_000,
    })
    expect(c).toBeGreaterThan(0)
  })
  it("charges cached tokens at the cached rate, not the input rate", () => {
    const plain = costUsd(SONNET, { inputTokens: 1000 })
    const cached = costUsd(SONNET, { inputTokens: 1000, cachedInputTokens: 1000 })
    expect(cached).toBeLessThan(plain)
  })
  it("prices Gemini 3.8 Flash at the 2027 list price", () => {
    const c = costUsd("google/gemini-3.8-flash", { inputTokens: 1_000_000, outputTokens: 1_000_000 })
    expect(c).toBeCloseTo(1.5 + 7.5, 6)
  })
  it("throws for an unknown model", () => {
    expect(() => costUsd("x/unknown", { inputTokens: 1 })).toThrow()
  })
})

describe("spend cap", () => {
  it("sums today's spend and flips over at the cap", async () => {
    const db = await setup()
    await recordSpend(db, "u1", SONNET, 0.4, NOW)
    await recordSpend(db, "u1", SONNET, 0.4, NOW)
    expect(await spentToday(db, "u1", NOW)).toBe(0.8)
    expect(await overCap(db, "u1", NOW)).toEqual({ over: false, spent: 0.8, cap: 1 })
    await recordSpend(db, "u1", SONNET, 0.4, NOW)
    expect((await overCap(db, "u1", NOW)).over).toBe(true)
  })
  it("ignores yesterday (UTC)", async () => {
    const db = await setup()
    await recordSpend(db, "u1", SONNET, 5, new Date("2026-12-04T23:59:59Z"))
    expect(await spentToday(db, "u1", NOW)).toBe(0)
  })
  it("is over when spent equals the cap", async () => {
    const db = await setup()
    await recordSpend(db, "u1", SONNET, 1, NOW)
    expect((await overCap(db, "u1", NOW)).over).toBe(true)
  })
  it("settings override env; env overrides default; bad env falls back", async () => {
    const db = await setup()
    expect(await dailyCap(db, "u1")).toBe(1)
    process.env.RUSTLY_DAILY_CAP_USD = "3"
    expect(await dailyCap(db, "u1")).toBe(3)
    process.env.RUSTLY_DAILY_CAP_USD = "abc"
    expect(await dailyCap(db, "u1")).toBe(1)
    process.env.RUSTLY_DAILY_CAP_USD = ""
    expect(await dailyCap(db, "u1")).toBe(1)
    process.env.RUSTLY_DAILY_CAP_USD = "3"
    await db.insert(settings).values({ userId: "u1", dailyCapUsd: "2" })
    expect(await dailyCap(db, "u1")).toBe(2)
  })
  it("only counts the given user", async () => {
    const db = await setup()
    await db.insert(user).values({ id: "u2", name: "U", email: "u@example.com" })
    await recordSpend(db, "u2", SONNET, 0.9, NOW)
    expect(await spentToday(db, "u1", NOW)).toBe(0)
    expect(await db.select().from(spendEvent)).toHaveLength(1)
  })
})

describe("CAP_MESSAGE", () => {
  it("formats the cap", () => {
    expect(CAP_MESSAGE(1)).toBe(
      "You've reached today's tutor budget ($1.00). It resets at midnight UTC — your progress is saved.",
    )
  })
})
