import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import type { Recipe, RecipeDraft } from '../../lib/types'
import { basisOf } from './servings'

export async function listRecipes(): Promise<Recipe[]> {
  const { data, error } = await supabase.from('recipes').select('*').order('created_at', { ascending: false })
  if (error) throw error
  return data as Recipe[]
}

export async function getRecipe(id: string): Promise<Recipe | null> {
  const { data, error } = await supabase.from('recipes').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return data as Recipe | null
}

export async function findBySourceUrl(url: string): Promise<Recipe | null> {
  const { data } = await supabase.from('recipes').select('*').eq('source_url', url).limit(1)
  return (data?.[0] as Recipe) ?? null
}

export async function createRecipe(householdId: string, draft: RecipeDraft): Promise<Recipe> {
  const { data, error } = await supabase
    .from('recipes')
    .insert({ ...draft, household_id: householdId })
    .select()
    .single()
  if (error) throw error
  return data as Recipe
}

export async function updateRecipe(id: string, patch: Partial<RecipeDraft>): Promise<Recipe> {
  const { data, error } = await supabase.from('recipes').update(patch).eq('id', id).select().single()
  if (error) throw error
  return data as Recipe
}

export async function deleteRecipe(id: string): Promise<void> {
  const { error } = await supabase.from('recipes').delete().eq('id', id)
  if (error) throw error
}

/** Asks the recipe reader how many meal-prep servings an ingredient list makes. */
export async function estimateServings(ingredients: string[]): Promise<number | null> {
  const { data, error } = await supabase.functions.invoke('extract-recipe', { body: { mode: 'estimate', ingredients } })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const body = await error.context.json().catch(() => null)
      throw new Error(body?.error ?? 'Couldn’t estimate servings. Try again.')
    }
    throw new Error("Couldn't reach the recipe reader. Check your connection and try again.")
  }
  const n = (data as { estimated_servings: number | null }).estimated_servings
  return typeof n === 'number' && n >= 1 && n <= 200 ? n : null
}

/** Estimates servings from the recipe's current ingredients and saves the result. */
export async function refreshEstimate(r: Recipe): Promise<Recipe> {
  const n = await estimateServings(r.ingredients)
  return updateRecipe(r.id, { est_servings: n, est_servings_basis: basisOf(r.ingredients) })
}

export interface ExtractResult {
  has_recipe: boolean
  platform: Recipe['platform']
  source_url: string | null
  title: string
  author: string | null
  thumbnail_url: string | null
  style: string
  ingredients: string[]
  instructions: string[]
  servings: string | null
  prep_time: string | null
  raw_text: string | null
  estimated_servings?: number | null
  /** Per serving, only when the recipe states them. */
  macros?: { calories: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null } | null
  /** With photos: which photo (0-based) shows the finished dish, if any. */
  picture_photo?: number | null
  warnings: string[]
}

/** Asks the server to read a link, pasted text and/or photos (base64 JPEGs) and pull out the recipe. */
export async function extractRecipe(
  input: { url?: string; text?: string; photos?: string[]; styles: string[] },
): Promise<ExtractResult> {
  const { data, error } = await supabase.functions.invoke('extract-recipe', { body: input })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const body = await error.context.json().catch(() => null)
      throw new Error(body?.error ?? 'The recipe reader had a problem. Try again.')
    }
    throw new Error("Couldn't reach the recipe reader. Check your connection and try again.")
  }
  return data as ExtractResult
}

/** Saves a photo (base64 JPEG) as a meal picture and returns its address. */
export async function savePicture(image: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('extract-recipe', { body: { mode: 'picture', image } })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const body = await error.context.json().catch(() => null)
      throw new Error(body?.error ?? 'Couldn’t save the picture. Try again.')
    }
    throw new Error("Couldn't reach the server to save the picture. Check your connection and try again.")
  }
  return (data as { thumbnail_url: string }).thumbnail_url
}
