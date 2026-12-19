export type Platform = 'tiktok' | 'instagram' | 'youtube' | 'website' | 'other'

export interface Household {
  id: string
  name: string
  invite_code: string
  created_by: string | null
  shop_day: number // 0 = Sunday ... 6 = Saturday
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
  est_servings: number | null // meal-prep servings estimated from the ingredients
  est_servings_basis: string | null // the ingredient list that estimate was made from
  // Macros per serving as the recipe states them (see meals/macros.ts). Null = not given.
  macro_calories: number | null
  macro_protein: number | null
  macro_carbs: number | null
  macro_fat: number | null
  macros_estimated: boolean // estimated by Claude from the ingredients, not stated by the recipe
  created_at: string
  updated_at: string
}

export type RecipeDraft = Omit<Recipe, 'id' | 'household_id' | 'added_by' | 'created_at' | 'updated_at'>

export type MealSlot = 'lunch' | 'dinner'

export type RecipeSummary = Pick<
  Recipe,
  'id' | 'title' | 'style' | 'thumbnail_url' | 'est_servings' | 'servings' |
  'macro_calories' | 'macro_protein' | 'macro_carbs' | 'macro_fat' | 'macros_estimated' | 'ingredients'
>

/** One cook of a saved recipe. It can cover several lunches and dinners. */
export interface Batch {
  id: string
  household_id: string
  recipe_id: string
  servings: number | null // how many servings you make
  week_start: string // the Sunday of the week it's cooked for
  cook_date: string | null // empty = automatic (see plan/storage.ts)
  fridge_days: number // meals later than this many days after cooking are frozen
  created_at: string
  recipe?: RecipeSummary | null
  /** Every meal this batch covers. */
  entries?: Pick<PlanEntry, 'id' | 'plan_date' | 'slot'>[]
}

export interface PlanEntry {
  id: string
  household_id: string
  plan_date: string // YYYY-MM-DD
  slot: MealSlot
  batch_id: string | null
  label: string | null // free text such as "Eat out", when there's no batch
  calories_per_person: number | null // for the future calorie tracker
  auto: boolean // placed by "Plan my week" (re-planning may move it); false once added or changed by hand
  added_by: string | null
  created_at: string
  batch?: (Pick<Batch, 'id' | 'servings' | 'recipe_id'> & { recipe: RecipeSummary | null }) | null
}

export interface GroceryList {
  id: string
  household_id: string
  trip_date: string // the shopping day, YYYY-MM-DD
  covers_to: string // last day of meals this trip covers
  plan_signature: string | null
  built_at: string
}

export interface GroceryItem {
  id: string
  household_id: string
  list_id: string
  name: string
  amount: string | null
  section: string
  for_meals: string[]
  is_staple: boolean
  manual: boolean
  is_new: boolean
  checked: boolean
  checked_by: string | null
  sort: number
  created_at: string
}
