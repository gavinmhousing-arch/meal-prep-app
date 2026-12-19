import type { MealSlot } from '../../lib/types'

/**
 * "Plan my week": spreads the week's batches across lunches and dinners.
 *
 * - A batch covers floor(servings / people) meals (1 serving per person per meal,
 *   until calorie goals exist).
 * - Meals placed by hand, and anything on a past day, stay where they are and
 *   count toward their batch. Meals the planner placed earlier on today or later
 *   are cleared and placed again.
 * - A batch is first eaten as dinner on the day it's cooked: it can only start in
 *   a dinner slot (its set cook day's dinner, if it has one), and only fills
 *   later slots after that.
 * - Free slots are filled from the earliest, avoiding the same batch twice in a
 *   row where possible, and preferring batches already cooked over starting a
 *   new one. Leftover slots stay empty.
 */

export interface PlannerBatch {
  id: string
  servings: number | null
  /** Meals this batch already covers outside this week. */
  elsewhere?: number
  /** A cook day picked by hand; empty = the planner picks one. */
  cook_date?: string | null
}
export interface PlannerEntry { id: string; plan_date: string; slot: MealSlot; batch_id: string | null; auto: boolean }
export interface PlannerInput {
  batches: PlannerBatch[]
  entries: PlannerEntry[]
  days: string[] // the week, Sunday first
  today: string
  people: number
}
export interface PlannerResult {
  remove: string[] // entry ids
  add: { plan_date: string; slot: MealSlot; batch_id: string }[]
  /** Meals that didn't fit because every slot was taken, by batch id. */
  unplaced: Record<string, number>
}

const SLOT_ORDER: MealSlot[] = ['lunch', 'dinner']

export function mealsFor(servings: number | null, people: number): number {
  return servings ? Math.floor(servings / Math.max(1, people)) : 0
}

export function planWeek({ batches, entries, days, today, people }: PlannerInput): PlannerResult {
  const replaceable = (e: PlannerEntry) => e.auto && e.plan_date >= today
  const remove = entries.filter(replaceable).map((e) => e.id)
  const kept = entries.filter((e) => !replaceable(e))

  const need = new Map<string, number>()
  for (const b of batches) {
    const have = kept.filter((e) => e.batch_id === b.id).length + (b.elsewhere ?? 0)
    need.set(b.id, Math.max(0, mealsFor(b.servings, people) - have))
  }

  // Every slot of the week in order, with what's already in it.
  const slots = days.flatMap((date) => SLOT_ORDER.map((slot) => ({ date, slot })))
  const filled: (string | null | undefined)[] = slots.map(({ date, slot }) => {
    const here = kept.filter((e) => e.plan_date === date && e.slot === slot)
    if (!here.length) return undefined // free
    return here[0].batch_id // null for free text
  })

  // Where each batch starts (its cook-day dinner, or its first meal already on the plan).
  const dinnerIndex = (date: string) => (date < days[0] ? -1 : date > days[days.length - 1] ? Infinity : days.indexOf(date) * 2 + 1)
  const start = new Map<string, number>()
  for (const b of batches) {
    if (b.cook_date) start.set(b.id, dinnerIndex(b.cook_date))
    else if (b.elsewhere) start.set(b.id, -1)
    else {
      const first = slots.findIndex(({ date, slot }) => kept.some((e) => e.batch_id === b.id && e.plan_date === date && e.slot === slot))
      if (first >= 0) start.set(b.id, first)
    }
  }

  const add: PlannerResult['add'] = []
  slots.forEach(({ date, slot }, i) => {
    if (date < today || filled[i] !== undefined) return
    const prev = filled[i - 1] ?? null
    const next = filled[i + 1] ?? null
    const open = batches.filter((b) => (need.get(b.id) ?? 0) > 0)
    // A batch cooked today (set by hand) is tonight's dinner.
    const cookedToday = open.find((b) => b.cook_date && start.get(b.id) === i)
    const candidates = cookedToday
      ? [cookedToday]
      : open.filter((b) => {
          const s = start.get(b.id)
          return s === undefined ? slot === 'dinner' : s < i
        })
    if (!candidates.length) return
    const avoid = (b: PlannerBatch) => Number(b.id === prev) + Number(b.id === next)
    const fresh = (b: PlannerBatch) => Number(!start.has(b.id)) // would need cooking today
    const better = (b: PlannerBatch, best: PlannerBatch) =>
      avoid(b) !== avoid(best) ? avoid(b) < avoid(best)
        : fresh(b) !== fresh(best) ? fresh(b) < fresh(best)
          : need.get(b.id)! > need.get(best.id)!
    const pick = candidates.reduce((best, b) => (better(b, best) ? b : best))
    if (!start.has(pick.id)) start.set(pick.id, i)
    need.set(pick.id, need.get(pick.id)! - 1)
    filled[i] = pick.id
    add.push({ plan_date: date, slot, batch_id: pick.id })
  })

  const unplaced: Record<string, number> = {}
  for (const [id, n] of need) if (n > 0) unplaced[id] = n
  return { remove, add, unplaced }
}
