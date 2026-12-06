export type Streak = { current: number; best: number; freezes: number; usedFreezeOn: string[] }

const DAY_MS = 86_400_000
const MAX_FREEZES = 2
const DAYS_PER_FREEZE = 7

function dayNumber(day: string): number {
  return Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS)
}

function dayString(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10)
}

/**
 * The streak over UTC pass days ("yyyy-mm-dd"). Walks the days in order: the
 * next day adds 1; a gap of exactly one missed day spends a freeze if there
 * is one (the streak carries on and the missed day is listed in
 * usedFreezeOn); any other gap starts a new streak. Each 7th day of a streak
 * earns a freeze, holding at most 2; freezes survive a reset (they were
 * earned). `current` is the streak ending today or yesterday (or the day
 * before yesterday while a freeze is held, since a pass today saves it), else 0.
 */
export function computeStreak(days: string[], today: string): Streak {
  const sorted = [...new Set(days.map(dayNumber))].sort((a, b) => a - b)
  let streak = 0
  let best = 0
  let freezes = 0
  let usedFreezeOn: string[] = []
  let prev: number | null = null
  for (const d of sorted) {
    const gap = prev === null ? Infinity : d - prev
    if (gap === 1) {
      streak += 1
    } else if (gap === 2 && freezes > 0) {
      freezes -= 1
      usedFreezeOn.push(dayString(d - 1))
      streak += 1
    } else {
      streak = 1
      usedFreezeOn = []
    }
    if (streak % DAYS_PER_FREEZE === 0) freezes = Math.min(MAX_FREEZES, freezes + 1)
    best = Math.max(best, streak)
    prev = d
  }
  // Live through today or yesterday; also the day after a missed day while a
  // freeze could still bridge it (it is only spent by the pass that uses it).
  const since = prev === null ? Infinity : dayNumber(today) - prev
  const live = since <= 1 || (since === 2 && freezes > 0)
  return { current: live ? streak : 0, best, freezes, usedFreezeOn: live ? usedFreezeOn : [] }
}
