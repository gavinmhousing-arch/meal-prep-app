import type { Recipe } from '../../lib/types'

/**
 * Estimated servings: how many meal-prep containers a recipe's ingredients make
 * (one container = a filling adult meal, about 5-6 oz cooked protein plus carbs
 * and veg). Worked out by the recipe reader and stored with the ingredient list
 * it was based on, so a changed list can be estimated again.
 */

export function basisOf(ingredients: string[]): string {
  return ingredients.map((s) => s.trim()).filter(Boolean).join('\n')
}

/** True when the recipe has ingredients but no estimate for this exact list. */
export function needsEstimate(r: Pick<Recipe, 'ingredients' | 'est_servings_basis'>): boolean {
  const basis = basisOf(r.ingredients)
  return basis !== '' && r.est_servings_basis !== basis
}

/** "~6" */
export function estLabel(n: number): string {
  return `~${n}`
}

/** The recipe's estimate, else the first number in its stated servings ("4 servings" -> 4). */
export function defaultServings(r: Pick<Recipe, 'est_servings'> & Partial<Pick<Recipe, 'servings'>>): string {
  if (r.est_servings && r.est_servings >= 1 && r.est_servings <= 200) return String(r.est_servings)
  const m = r.servings?.match(/\d+/)
  return m && Number(m[0]) >= 1 && Number(m[0]) <= 200 ? m[0] : ''
}
