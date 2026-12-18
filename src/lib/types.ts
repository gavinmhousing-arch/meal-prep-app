export type Platform = 'tiktok' | 'instagram' | 'youtube' | 'website' | 'other'

export interface Household {
  id: string
  name: string
  invite_code: string
  created_by: string | null
}

export interface Profile {
  id: string
  display_name: string | null
  household_id: string | null
  goal: 'build_muscle' | 'lose_fat' | 'maintain' | null
}

export interface Recipe {
  id: string
  household_id: string
  added_by: string | null
  source_url: string | null
  platform: Platform
  title: string
  author: string | null
  thumbnail_url: string | null
  style: string
  ingredients: string[]
  instructions: string[]
  servings: string | null
  prep_time: string | null
  notes: string | null
  raw_text: string | null
  favorite: boolean
  created_at: string
  updated_at: string
}

export type RecipeDraft = Omit<Recipe, 'id' | 'household_id' | 'added_by' | 'created_at' | 'updated_at'>

export type MealSlot = 'lunch' | 'dinner'

export interface PlanEntry {
  id: string
  household_id: string
  plan_date: string // YYYY-MM-DD
  slot: MealSlot
  recipe_id: string | null
  label: string | null
  servings: number | null
  added_by: string | null
  created_at: string
  /** The saved meal, filled in when the entry has one. */
  recipe?: Pick<Recipe, 'id' | 'title' | 'style' | 'thumbnail_url'> | null
}
