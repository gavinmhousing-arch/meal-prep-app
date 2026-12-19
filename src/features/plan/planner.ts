import type { MealSlot } from '../../lib/types'

/**
 * "Plan my week": spreads the week's batches across lunches and dinners.
 *
 * - A batch covers floor(servings / people) meals (1 serving per person per meal,
 *   until calorie goals exist).
 * - Meals placed by hand, and anything on a past day, stay where they are and
 *   count toward their batch. Meals the planner placed earlier on today or later
 *   are cleared and placed again.
 * - Free slots are filled from the earliest, avoiding the same batch twice in a
 *   row where possible. Leftover slots stay empty.
 */

export interface PlannerBatch {
  id: string
  servings: number | null
  /** Meals this batch already covers outside this week. */
  elsewhere?: number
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

  const add: PlannerResult['add'] = []
  slots.forEach(({ date, slot }, i) => {
    if (date < today || filled[i] !== undefined) return
    const prev = filled[i - 1] ?? null
    const next = filled[i + 1] ?? null
    const candidates = batches.filter((b) => (need.get(b.id) ?? 0) > 0)
    if (!candidates.length) return
    const avoid = (b: PlannerBatch) => Number(b.id === prev) + Number(b.id === next)
    const pick = candidates.reduce((best, b) =>
      avoid(b) < avoid(best) || (avoid(b) === avoid(best) && need.get(b.id)! > need.get(best.id)!) ? b : best,
    )
    need.set(pick.id, need.get(pick.id)! - 1)
    filled[i] = pick.id
    add.push({ plan_date: date, slot, batch_id: pick.id })
  })

  const unplaced: Record<string, number> = {}
  for (const [id, n] of need) if (n > 0) unplaced[id] = n
  return { remove, add, unplaced }
}
