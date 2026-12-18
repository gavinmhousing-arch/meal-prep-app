import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import type { Recipe, RecipeDraft } from '../../lib/types'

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
  warnings: string[]
}

/** Asks the server to read a link and/or pasted text and pull out the recipe. */
export async function extractRecipe(input: { url?: string; text?: string; styles: string[] }): Promise<ExtractResult> {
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
