const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "Saturday 5 Dec", in UTC (sessions are UTC days). */
export function kickerDate(d: Date): string {
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
}

/** "9h 20m", or "45m" under an hour. */
export function formatMinutes(total: number): string {
  const m = Math.max(0, Math.round(total))
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`
}

export const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many)
