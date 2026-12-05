import { randomUUID } from "node:crypto"
import { and, eq, sql } from "drizzle-orm"
import type { Db } from "./db/client"
import { settings, spendEvent } from "./db/schema"

/**
 * USD per million tokens. Checked 2026-12-05 against
 * https://platform.claude.com/docs/en/about-claude/pricing — prices change, so
 * recheck. Used only when the gateway reports no cost. Haiku 5.5 is the
 * "prompts up to 100,000 tokens" tier (the tutor's prompts are far smaller).
 */
export const PRICES: Record<
  string,
  { input: number; output: number; cachedInput: number }
> = {
  "anthropic/claude-sonnet-5-5": { input: 2, output: 10, cachedInput: 0.1 },
  "anthropic/claude-haiku-5-5": { input: 0.1, output: 0.5, cachedInput: 0.01 },
  // Checked 2026-12-06 at https://ai.google.dev/gemini-api/docs/pricing (paid
  // tier). These are the prices from 2027-01-01; until then they're half this,
  // so the cap errs on the safe side. A free-tier key isn't charged at all.
  "google/gemini-3.8-flash": { input: 1.5, output: 7.5, cachedInput: 0.15 },
}

const DEFAULT_CAP_USD = 1

export function costUsd(
  model: string,
  usage: { inputTokens?: number; outputTokens?: number; cachedInputTokens?: number },
  gatewayCost?: number,
): number {
  if (gatewayCost !== undefined && Number.isFinite(gatewayCost)) return gatewayCost
  const p = PRICES[model]
  if (!p) throw new Error(`No price for model: ${model}`)
  const cached = usage.cachedInputTokens ?? 0
  // inputTokens is assumed to include cached tokens (AI SDK convention).
  const uncached = Math.max(0, (usage.inputTokens ?? 0) - cached)
  return (
    (uncached * p.input + cached * p.cachedInput + (usage.outputTokens ?? 0) * p.output) /
    1_000_000
  )
}

const utcDay = (d: Date) => d.toISOString().slice(0, 10)

export async function recordSpend(
  db: Db,
  userId: string,
  model: string,
  usd: number,
  now: Date = new Date(),
): Promise<void> {
  await db.insert(spendEvent).values({
    id: randomUUID(),
    userId,
    usd: usd.toFixed(6),
    model,
    day: utcDay(now),
  })
}

export async function spentToday(
  db: Db,
  userId: string,
  now: Date = new Date(),
): Promise<number> {
  const [row] = await db
    .select({ total: sql<string | null>`coalesce(sum(${spendEvent.usd}), 0)` })
    .from(spendEvent)
    .where(and(eq(spendEvent.userId, userId), eq(spendEvent.day, utcDay(now))))
  return Number(Number(row?.total ?? 0).toFixed(6))
}

function parseCap(v: string | null | undefined): number | undefined {
  if (v === null || v === undefined || v.trim() === "") return undefined
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : undefined
}

export async function dailyCap(db: Db, userId: string): Promise<number> {
  const [row] = await db
    .select({ cap: settings.dailyCapUsd })
    .from(settings)
    .where(eq(settings.userId, userId))
  return (
    parseCap(row?.cap) ?? parseCap(process.env.RUSTLY_DAILY_CAP_USD) ?? DEFAULT_CAP_USD
  )
}

export async function overCap(
  db: Db,
  userId: string,
  now: Date = new Date(),
): Promise<{ over: boolean; spent: number; cap: number }> {
  const [spent, cap] = await Promise.all([spentToday(db, userId, now), dailyCap(db, userId)])
  return { over: spent >= cap, spent, cap }
}

export const CAP_MESSAGE = (cap: number): string =>
  `You've reached today's tutor budget ($${cap.toFixed(2)}). It resets at midnight UTC — your progress is saved.`
