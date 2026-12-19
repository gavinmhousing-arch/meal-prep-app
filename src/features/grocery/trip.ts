import type { Batch, Recipe } from '../../lib/types'
import { addDays, fromISODate, today } from '../plan/dates'
import { cookDate } from '../plan/storage'

/**
 * Shopping trips. A household shops on one day of the week (Sunday by default).
 * A trip covers every batch cooked from that day up to the day before the next
 * trip. Built for one trip a week; the trip length is kept in one place so more
 * trips a week can be added later.
 */

export const TRIP_DAYS = 7

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** The next shopping day on or after `from` (today if it's a shopping day). */
export function nextTrip(shopDay: number, from: string = today()): string {
  const dow = fromISODate(from).getDay()
  return addDays(from, (shopDay - dow + 7) % 7)
}

/**
 * The list to open by default: the current trip (the latest shopping day up to
 * today), or the next one on the day before shopping, when you're getting ready.
 */
export function defaultTrip(shopDay: number, from: string = today()): string {
  const upcoming = nextTrip(shopDay, from)
  if (upcoming === from || upcoming === addDays(from, 1)) return upcoming
  return addDays(upcoming, -TRIP_DAYS)
}

export function tripEnd(trip: string): string {
  return addDays(trip, TRIP_DAYS - 1)
}

/** Batches whose cook day falls in the trip; batches not yet on the plan count by their week. */
export function batchesForTrip(batches: Batch[], trip: string): Batch[] {
  const end = tripEnd(trip)
  return batches.filter((b) => {
    const day = cookDate(b) ?? b.week_start
    return day >= trip && day <= end
  })
}

/** How many times the recipe to make: servings planned ÷ servings the recipe makes. */
export function scaleFor(batch: Pick<Batch, 'servings'>, recipe: Pick<Recipe, 'est_servings' | 'servings'>): number {
  if (!batch.servings) return 1
  const stated = Number(recipe.servings?.match(/\d+/)?.[0])
  const base = recipe.est_servings || (stated >= 1 ? stated : 0)
  return base ? Math.round((batch.servings / base) * 100) / 100 : 1
}

export interface TripRecipe {
  batchId: string
  title: string
  ingredients: string[]
  scale: number
  servings: number | null
}

/** What the list is built from, in a stable order. */
export function tripRecipes(batches: Batch[], recipes: Map<string, Recipe>): TripRecipe[] {
  return batches
    .map((b) => {
      const r = recipes.get(b.recipe_id)
      return r ? { batchId: b.id, title: r.title, ingredients: r.ingredients, scale: scaleFor(b, r), servings: b.servings } : null
    })
    .filter((x): x is TripRecipe => !!x && x.ingredients.length > 0)
    .sort((a, b) => a.batchId.localeCompare(b.batchId))
}

/** A short fingerprint of the trip's recipes, to notice when the plan changed after the list was built. */
export function planSignature(list: TripRecipe[]): string {
  const text = JSON.stringify(list.map((r) => [r.batchId, r.title, r.scale, r.ingredients]))
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0
  return `${list.length}:${(h >>> 0).toString(36)}`
}
