import type { Batch, MealSlot } from '../../lib/types'
import { addDays, byMealTime, fromISODate } from './dates'

/**
 * When to cook a batch, and which of its meals keep in the fridge or need freezing.
 * A meal is fine from the fridge up to `fridge_days` days after the cook day
 * (cooked Sunday, 3 days: Sunday to Wednesday). Later meals get frozen on the cook
 * day and moved to the fridge the evening before.
 */

export type Storage = 'fridge' | 'frozen' | 'before-cooking'

type Meal = { id: string; plan_date: string; slot: MealSlot }

function daysBetween(a: string, b: string): number {
  return Math.round((fromISODate(b).getTime() - fromISODate(a).getTime()) / 86_400_000)
}

/** The day of the first meal, or the day before if it's a lunch (so it's ready to pack). */
export function autoCookDate(entries: Meal[] | undefined): string | null {
  const first = [...(entries ?? [])].sort(byMealTime)[0]
  if (!first) return null
  return first.slot === 'lunch' ? addDays(first.plan_date, -1) : first.plan_date
}

export function cookDate(batch: Pick<Batch, 'cook_date' | 'entries'>): string | null {
  return batch.cook_date ?? autoCookDate(batch.entries)
}

export function storageFor(mealDate: string, cook: string | null, fridgeDays: number): Storage {
  if (!cook) return 'fridge'
  const d = daysBetween(cook, mealDate)
  if (d < 0) return 'before-cooking'
  return d > fridgeDays ? 'frozen' : 'fridge'
}

export interface BatchStorage {
  cook: string | null
  frozen: Meal[]
  early: Meal[] // planned before the cook day
}

export function batchStorage(batch: Pick<Batch, 'cook_date' | 'entries' | 'fridge_days'>): BatchStorage {
  const cook = cookDate(batch)
  const meals = batch.entries ?? []
  return {
    cook,
    frozen: meals.filter((e) => storageFor(e.plan_date, cook, batch.fridge_days) === 'frozen'),
    early: meals.filter((e) => storageFor(e.plan_date, cook, batch.fridge_days) === 'before-cooking'),
  }
}
