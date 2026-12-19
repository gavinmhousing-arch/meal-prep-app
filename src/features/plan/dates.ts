/**
 * Date helpers for the meal plan. Dates are plain "YYYY-MM-DD" strings in the
 * phone's own time zone, so a meal planned for Tuesday stays on Tuesday.
 */

export function toISODate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function fromISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function isISODate(s: string | null | undefined): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(fromISODate(s).getTime())
}

export function addDays(s: string, n: number): string {
  const d = fromISODate(s)
  d.setDate(d.getDate() + n)
  return toISODate(d)
}

/** The Sunday that starts the week containing this date. */
export function weekStart(s: string): string {
  return addDays(s, -fromISODate(s).getDay())
}

export function today(): string {
  return toISODate(new Date())
}

export function weekDays(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

/** "Tue, Dec 22" */
export function dayLabel(s: string): string {
  return fromISODate(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

/** "Dec 20 – 26" or "Dec 27 – Jan 2" */
export function weekLabel(start: string): string {
  const a = fromISODate(start)
  const b = fromISODate(addDays(start, 6))
  const month = (d: Date) => d.toLocaleDateString(undefined, { month: 'short' })
  return a.getMonth() === b.getMonth()
    ? `${month(a)} ${a.getDate()} – ${b.getDate()}`
    : `${month(a)} ${a.getDate()} – ${month(b)} ${b.getDate()}`
}

/** "Mon lunch" */
export function shortMeal(date: string, slot: string): string {
  return `${fromISODate(date).toLocaleDateString(undefined, { weekday: 'short' })} ${slot}`
}

/** Sorts meals by day, lunch before dinner. */
export function byMealTime(a: { plan_date: string; slot: string }, b: { plan_date: string; slot: string }): number {
  return a.plan_date.localeCompare(b.plan_date) || (a.slot === b.slot ? 0 : a.slot === 'lunch' ? -1 : 1)
}
