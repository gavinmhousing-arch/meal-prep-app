import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import type { NutritionGoal } from './nutrition'

export interface FoodLog {
  id: string
  log_date: string
  description: string
  calories: number
  protein: number | null
  carbs: number | null
  fat: number | null
  estimated: boolean
  created_at: string
}

export interface WeightLog { logged_on: string; weight_kg: number }

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v)) // numeric columns can arrive as text

export async function getGoal(): Promise<NutritionGoal | null> {
  const { data, error } = await supabase.from('nutrition_goals').select('*').maybeSingle()
  if (error) throw error
  if (!data) return null
  return { ...data, height_cm: num(data.height_cm), weight_kg: num(data.weight_kg) } as NutritionGoal
}

export async function saveGoal(goal: Omit<NutritionGoal, 'user_id'>): Promise<void> {
  const { data: auth } = await supabase.auth.getUser()
  const { error } = await supabase
    .from('nutrition_goals')
    .upsert({ ...goal, user_id: auth.user?.id, updated_at: new Date().toISOString() })
  if (error) throw error
}

export async function listFood(date: string): Promise<FoodLog[]> {
  const { data, error } = await supabase.from('food_logs').select('*').eq('log_date', date).order('created_at')
  if (error) throw error
  return (data ?? []).map((f) => ({ ...f, protein: num(f.protein), carbs: num(f.carbs), fat: num(f.fat) })) as FoodLog[]
}

/** Recently logged foods (newest first, one per description) for one-tap logging. */
export async function recentFoods(limit = 8): Promise<FoodLog[]> {
  const { data, error } = await supabase.from('food_logs').select('*').order('created_at', { ascending: false }).limit(60)
  if (error) throw error
  const seen = new Set<string>()
  const out: FoodLog[] = []
  for (const f of data ?? []) {
    const key = f.description.trim().toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ ...f, protein: num(f.protein), carbs: num(f.carbs), fat: num(f.fat) } as FoodLog)
    if (out.length >= limit) break
  }
  return out
}

export type FoodDraft = Pick<FoodLog, 'log_date' | 'description' | 'calories' | 'protein' | 'carbs' | 'fat' | 'estimated'>

export async function addFood(food: FoodDraft): Promise<void> {
  const { error } = await supabase.from('food_logs').insert(food)
  if (error) throw error
}

export async function updateFood(id: string, patch: Partial<FoodDraft>): Promise<void> {
  const { error } = await supabase.from('food_logs').update(patch).eq('id', id)
  if (error) throw error
}

export async function deleteFood(id: string): Promise<void> {
  const { error } = await supabase.from('food_logs').delete().eq('id', id)
  if (error) throw error
}

export interface FoodEstimate {
  summary: string
  calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
  assumptions: string[]
}

/** Asks Claude to count the calories and macros of food described in words. */
export async function countFood(text: string): Promise<FoodEstimate> {
  const { data, error } = await supabase.functions.invoke('extract-recipe', { body: { mode: 'food', text } })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const body = await error.context.json().catch(() => null)
      throw new Error(body?.error ?? 'Couldn’t count that. Try again.')
    }
    throw new Error("Couldn't reach the server. Check your connection and try again.")
  }
  return data as FoodEstimate
}

/** Your changes to planned meals in a date range: entry id -> servings eaten (0 = skipped). */
export async function listPlanMealLogs(entryIds: string[]): Promise<Map<string, number>> {
  if (!entryIds.length) return new Map()
  const { data, error } = await supabase.from('plan_meal_logs').select('entry_id, servings').in('entry_id', entryIds)
  if (error) throw error
  return new Map((data ?? []).map((r) => [r.entry_id as string, Number(r.servings)]))
}

/** Records how much of a planned meal you ate; null goes back to "as planned". */
export async function setPlanMealServings(entryId: string, servings: number | null): Promise<void> {
  if (servings === null) {
    const { error } = await supabase.from('plan_meal_logs').delete().eq('entry_id', entryId)
    if (error) throw error
    return
  }
  const { data: auth } = await supabase.auth.getUser()
  const { error } = await supabase.from('plan_meal_logs').upsert({ user_id: auth.user?.id, entry_id: entryId, servings })
  if (error) throw error
}

export async function listWeights(): Promise<WeightLog[]> {
  const { data, error } = await supabase.from('weight_logs').select('logged_on, weight_kg').order('logged_on')
  if (error) throw error
  return (data ?? []).map((w) => ({ logged_on: w.logged_on, weight_kg: Number(w.weight_kg) }))
}

export async function logWeight(date: string, weightKg: number): Promise<void> {
  const { data: auth } = await supabase.auth.getUser()
  const { error } = await supabase.from('weight_logs').upsert({ user_id: auth.user?.id, logged_on: date, weight_kg: weightKg })
  if (error) throw error
}

export async function deleteWeight(date: string): Promise<void> {
  const { error } = await supabase.from('weight_logs').delete().eq('logged_on', date)
  if (error) throw error
}
