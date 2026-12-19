import type { PlanEntry } from '../../lib/types'
import { perContainer, scaleMacros } from '../meals/macros'
import type { FoodLog } from './api'
import type { Targets } from './nutrition'

export interface Totals { calories: number; protein: number; carbs: number; fat: number }

/** One planned lunch or dinner as it counts for you today. */
export interface PlannedMeal {
  entry: PlanEntry
  title: string
  planned: number // servings you'd eat as planned (step 1: 1 each; step 2: your portion)
  eaten: number // planned, or what you changed it to (0 = skipped)
  changed: boolean
  perServing: Totals | null // null = no macros yet (not counted)
  estimated: boolean // macros estimated or converted, not exact
}

const zero = (): Totals => ({ calories: 0, protein: 0, carbs: 0, fat: 0 })

export function plannedMeals(entries: PlanEntry[], changes: Map<string, number>): PlannedMeal[] {
  return entries.map((entry) => {
    const recipe = entry.batch?.recipe ?? null
    const planned = 1
    const change = changes.get(entry.id)
    let perServing: Totals | null = null
    let estimated = false
    if (recipe) {
      const c = perContainer(recipe)
      if (c && c.macros.calories !== null) {
        perServing = { calories: c.macros.calories, protein: c.macros.protein ?? 0, carbs: c.macros.carbs ?? 0, fat: c.macros.fat ?? 0 }
        estimated = !c.exact || recipe.macros_estimated
      }
    } else if (entry.calories_per_person) {
      perServing = { calories: entry.calories_per_person, protein: 0, carbs: 0, fat: 0 }
      estimated = true
    }
    return {
      entry,
      title: recipe?.title ?? entry.label ?? 'Meal',
      planned,
      eaten: change ?? planned,
      changed: change !== undefined,
      perServing,
      estimated,
    }
  })
}

export function mealTotals(m: PlannedMeal): Totals | null {
  if (!m.perServing) return null
  const s = scaleMacros(
    { calories: m.perServing.calories, protein: m.perServing.protein, carbs: m.perServing.carbs, fat: m.perServing.fat },
    m.eaten,
  )
  return { calories: s.calories ?? 0, protein: s.protein ?? 0, carbs: s.carbs ?? 0, fat: s.fat ?? 0 }
}

export function dayTotals(meals: PlannedMeal[], food: FoodLog[]): Totals {
  const t = zero()
  const add = (x: Partial<Totals>) => {
    t.calories += x.calories ?? 0
    t.protein += x.protein ?? 0
    t.carbs += x.carbs ?? 0
    t.fat += x.fat ?? 0
  }
  for (const m of meals) {
    const mt = mealTotals(m)
    if (mt) add(mt)
  }
  for (const f of food) add({ calories: f.calories, protein: f.protein ?? 0, carbs: f.carbs ?? 0, fat: f.fat ?? 0 })
  return { calories: Math.round(t.calories), protein: Math.round(t.protein), carbs: Math.round(t.carbs), fat: Math.round(t.fat) }
}

export function servingsLabel(n: number): string {
  if (n === 0) return 'Skipped'
  const whole = Math.floor(n)
  const frac = Math.round((n - whole) * 4) / 4
  const f = frac === 0.25 ? '¼' : frac === 0.5 ? '½' : frac === 0.75 ? '¾' : ''
  const text = whole ? `${whole}${f}` : f || '0'
  return `${text} serving${n > 1 ? 's' : ''}`
}

export type { Targets }
