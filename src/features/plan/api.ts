import { supabase } from '../../lib/supabase'
import type { MealSlot, PlanEntry } from '../../lib/types'

const SELECT = '*, recipe:recipes(id, title, style, thumbnail_url)'

/** Every planned meal from `from` to `to` (inclusive), oldest first. */
export async function listPlan(from: string, to: string): Promise<PlanEntry[]> {
  const { data, error } = await supabase
    .from('meal_plan_entries')
    .select(SELECT)
    .gte('plan_date', from)
    .lte('plan_date', to)
    .order('plan_date')
    .order('created_at')
  if (error) throw error
  return data as PlanEntry[]
}

export async function getPlanEntry(id: string): Promise<PlanEntry | null> {
  const { data, error } = await supabase.from('meal_plan_entries').select(SELECT).eq('id', id).maybeSingle()
  if (error) throw error
  return data as PlanEntry | null
}

export interface PlanDraft {
  plan_date: string
  slot: MealSlot
  recipe_id: string | null
  label: string | null
  servings: number | null
}

export async function addPlanEntry(householdId: string, draft: PlanDraft): Promise<void> {
  const { error } = await supabase.from('meal_plan_entries').insert({ ...draft, household_id: householdId })
  if (error) throw error
}

export async function updatePlanEntry(id: string, draft: PlanDraft): Promise<void> {
  const { error } = await supabase.from('meal_plan_entries').update(draft).eq('id', id)
  if (error) throw error
}

export async function deletePlanEntry(id: string): Promise<void> {
  const { error } = await supabase.from('meal_plan_entries').delete().eq('id', id)
  if (error) throw error
}
