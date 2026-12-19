import type { Recipe } from '../../lib/types'

/**
 * Macros. A recipe stores them per serving exactly as the recipe states (the Meals tab shows these unchanged).
 * The meal plan works in meal-prep containers, so it converts: whole recipe = per serving x the recipe's servings,
 * then divided by the estimated containers. The calorie tracker will later multiply per-container macros by
 * how many containers each person eats.
 */
export interface Macros { calories: number | null; protein: number | null; carbs: number | null; fat: number | null }

export type MacroFields = Pick<Recipe, 'macro_calories' | 'macro_protein' | 'macro_carbs' | 'macro_fat'>

export function recipeMacros(r: MacroFields): Macros | null {
  const m = { calories: r.macro_calories, protein: num(r.macro_protein), carbs: num(r.macro_carbs), fat: num(r.macro_fat) }
  return Object.values(m).some((v) => v !== null) ? m : null
}

function num(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v) // Postgres numeric columns can arrive as text
  return Number.isFinite(n) ? n : null
}

/** First number in the recipe's stated servings: "Serves 4-6" -> 4. */
export function statedServings(servings: string | null | undefined): number | null {
  const m = servings?.match(/\d+(\.\d+)?/)
  const n = m ? Number(m[0]) : NaN
  return n >= 1 && n <= 200 ? n : null
}

export function scaleMacros(m: Macros, factor: number): Macros {
  const f = (v: number | null, digits: number) => (v === null ? null : Math.round(v * factor * 10 ** digits) / 10 ** digits)
  return { calories: f(m.calories, 0), protein: f(m.protein, 0), carbs: f(m.carbs, 0), fat: f(m.fat, 0) }
}

/**
 * Macros per meal-prep container. `exact` is false when containers differ from the recipe's servings,
 * so the numbers are converted (an estimate). Null when the recipe has no macros.
 */
export function perContainer(
  r: MacroFields & Pick<Recipe, 'servings' | 'est_servings'>,
): { macros: Macros; exact: boolean } | null {
  const m = recipeMacros(r)
  if (!m) return null
  const stated = statedServings(r.servings)
  if (!stated || !r.est_servings || stated === r.est_servings) return { macros: m, exact: true }
  return { macros: scaleMacros(m, stated / r.est_servings), exact: false }
}

export function macroLine(m: Macros): string {
  const parts: string[] = []
  if (m.calories !== null) parts.push(`${Math.round(m.calories).toLocaleString()} cal`)
  if (m.protein !== null) parts.push(`${fmt(m.protein)} g protein`)
  if (m.carbs !== null) parts.push(`${fmt(m.carbs)} g carbs`)
  if (m.fat !== null) parts.push(`${fmt(m.fat)} g fat`)
  return parts.join(' · ')
}

function fmt(n: number): string {
  return (Math.round(n * 10) / 10).toLocaleString()
}
