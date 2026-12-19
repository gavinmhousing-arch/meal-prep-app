import { supabase } from '../../lib/supabase'
import type { Batch, MealSlot, PlanEntry } from '../../lib/types'
import { estimateRecipeMacros } from '../meals/api'
import { byMealTime } from './dates'

const RECIPE =
  'recipe:recipes(id, title, style, thumbnail_url, est_servings, servings, ingredients, macro_calories, macro_protein, macro_carbs, macro_fat, macros_estimated)'
const ENTRY = `*, batch:meal_batches(id, servings, recipe_id, ${RECIPE})`
const BATCH = `*, ${RECIPE}, entries:meal_plan_entries(id, plan_date, slot)`

/** Every planned meal from `from` to `to` (inclusive), oldest first. */
export async function listPlan(from: string, to: string): Promise<PlanEntry[]> {
  const { data, error } = await supabase
    .from('meal_plan_entries')
    .select(ENTRY)
    .gte('plan_date', from)
    .lte('plan_date', to)
    .order('plan_date')
    .order('created_at')
  if (error) throw error
  return data as PlanEntry[]
}

export async function getPlanEntry(id: string): Promise<PlanEntry | null> {
  const { data, error } = await supabase.from('meal_plan_entries').select(ENTRY).eq('id', id).maybeSingle()
  if (error) throw error
  return data as PlanEntry | null
}

/** Batches with all the meals they cover, sorted by their first meal. */
export async function listBatches(ids: string[]): Promise<Batch[]> {
  if (!ids.length) return []
  const { data, error } = await supabase.from('meal_batches').select(BATCH).in('id', ids)
  if (error) throw error
  const batches = data as Batch[]
  for (const b of batches) b.entries?.sort(byMealTime)
  return batches.sort((a, b) => (a.entries?.[0]?.plan_date ?? '').localeCompare(b.entries?.[0]?.plan_date ?? ''))
}

/** Batches cooked for weeks starting between `fromWeek` and `toWeek` (Sundays), plus any extra ids. */
export async function listBatchesForWeeks(fromWeek: string, toWeek: string, extraIds: string[] = []): Promise<Batch[]> {
  const { data, error } = await supabase
    .from('meal_batches')
    .select('id')
    .gte('week_start', fromWeek)
    .lte('week_start', toWeek)
  if (error) throw error
  return listBatches(Array.from(new Set([...data.map((r) => r.id as string), ...extraIds])))
}

export async function getBatch(id: string): Promise<Batch | null> {
  const [b] = await listBatches([id])
  return b ?? null
}

export async function createBatch(
  householdId: string,
  recipeId: string,
  servings: number | null,
  weekStart: string,
  extra: Partial<Pick<Batch, 'cook_date' | 'fridge_days'>> = {},
): Promise<string> {
  const { data, error } = await supabase
    .from('meal_batches')
    .insert({ household_id: householdId, recipe_id: recipeId, servings, week_start: weekStart, ...extra })
    .select('id')
    .single()
  if (error) throw error
  fillMissingMacros(recipeId) // in the background, so the calorie tracker can count this meal
  return data.id as string
}

/** Estimates macros for a planned recipe that has none. Quietly does nothing on failure (the tracker retries). */
async function fillMissingMacros(recipeId: string) {
  try {
    const { data } = await supabase
      .from('recipes')
      .select('id, ingredients, servings, est_servings, macro_calories')
      .eq('id', recipeId)
      .maybeSingle()
    if (data && data.macro_calories === null && data.ingredients?.length) await estimateRecipeMacros(data)
  } catch {
    // ignore
  }
}

export async function setBatchServings(id: string, servings: number | null): Promise<void> {
  const { error } = await supabase.from('meal_batches').update({ servings }).eq('id', id)
  if (error) throw error
}

export async function updateBatch(
  id: string,
  patch: Partial<Pick<Batch, 'servings' | 'cook_date' | 'fridge_days'>>,
): Promise<void> {
  const { error } = await supabase.from('meal_batches').update(patch).eq('id', id)
  if (error) throw error
}

/** Removes a batch and every meal it covers. */
export async function deleteBatch(id: string): Promise<void> {
  const { error } = await supabase.from('meal_batches').delete().eq('id', id)
  if (error) throw error
}

export interface PlanDraft {
  plan_date: string
  slot: MealSlot
  batch_id: string | null
  label: string | null
}

export async function addPlanEntry(householdId: string, draft: PlanDraft): Promise<void> {
  const { error } = await supabase.from('meal_plan_entries').insert({ ...draft, household_id: householdId })
  if (error) throw error
}

/** A change made by hand, so "Plan my week" leaves it alone afterwards. */
export async function updatePlanEntry(id: string, draft: PlanDraft): Promise<void> {
  const { error } = await supabase.from('meal_plan_entries').update({ ...draft, auto: false }).eq('id', id)
  if (error) throw error
}

/** Removes a planned meal. Its batch stays on the week's meals. */
export async function deletePlanEntry(id: string): Promise<void> {
  const { error } = await supabase.from('meal_plan_entries').delete().eq('id', id)
  if (error) throw error
}

/** Saves what "Plan my week" worked out: clears its old placements, adds the new ones. */
export async function applyPlan(
  householdId: string,
  remove: string[],
  add: { plan_date: string; slot: MealSlot; batch_id: string }[],
): Promise<void> {
  if (remove.length) {
    const { error } = await supabase.from('meal_plan_entries').delete().in('id', remove)
    if (error) throw error
  }
  if (add.length) {
    const rows = add.map((a) => ({ ...a, household_id: householdId, auto: true, label: null }))
    const { error } = await supabase.from('meal_plan_entries').insert(rows)
    if (error) throw error
  }
}
