import { supabase } from '../../lib/supabase'
import type { Batch, MealSlot, PlanEntry } from '../../lib/types'

const RECIPE = 'recipe:recipes(id, title, style, thumbnail_url)'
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
  for (const b of batches) b.entries?.sort((x, y) => x.plan_date.localeCompare(y.plan_date) || x.slot.localeCompare(y.slot))
  return batches.sort((a, b) => (a.entries?.[0]?.plan_date ?? '').localeCompare(b.entries?.[0]?.plan_date ?? ''))
}

/** Batches that cover at least one meal between `from` and `to`. */
export async function listBatchesBetween(from: string, to: string): Promise<Batch[]> {
  const { data, error } = await supabase
    .from('meal_plan_entries')
    .select('batch_id')
    .not('batch_id', 'is', null)
    .gte('plan_date', from)
    .lte('plan_date', to)
  if (error) throw error
  return listBatches(Array.from(new Set(data.map((r) => r.batch_id as string))))
}

export async function createBatch(householdId: string, recipeId: string, servings: number | null): Promise<string> {
  const { data, error } = await supabase
    .from('meal_batches')
    .insert({ household_id: householdId, recipe_id: recipeId, servings })
    .select('id')
    .single()
  if (error) throw error
  return data.id as string
}

export async function setBatchServings(id: string, servings: number | null): Promise<void> {
  const { error } = await supabase.from('meal_batches').update({ servings }).eq('id', id)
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

export async function updatePlanEntry(id: string, draft: PlanDraft): Promise<void> {
  const { error } = await supabase.from('meal_plan_entries').update(draft).eq('id', id)
  if (error) throw error
}

/** Removes a planned meal. Its batch is removed too once it covers no meals (done by the database). */
export async function deletePlanEntry(id: string): Promise<void> {
  const { error } = await supabase.from('meal_plan_entries').delete().eq('id', id)
  if (error) throw error
}
