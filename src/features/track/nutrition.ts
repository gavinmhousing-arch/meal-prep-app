/**
 * Daily calorie and macro targets.
 * Calories: Mifflin-St Jeor resting burn x activity, then -500 for losing fat or +300 for building muscle,
 * never below a safe minimum. Protein: 1 g per lb of body weight (0.8 when maintaining). Fat: 27% of calories.
 * Carbs: whatever is left. Your own numbers replace any of these.
 */
export type Sex = 'male' | 'female'
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active'
export type Goal = 'lose_fat' | 'build_muscle' | 'maintain'

export interface NutritionGoal {
  user_id: string
  sex: Sex | null
  birth_year: number | null
  height_cm: number | null
  weight_kg: number | null
  activity: Activity
  goal: Goal
  custom_calories: number | null
  custom_protein: number | null
  custom_carbs: number | null
  custom_fat: number | null
  lunch_share: number
}

export interface Targets { calories: number; protein: number; carbs: number; fat: number }

export const ACTIVITY: Record<Activity, { label: string; hint: string; factor: number }> = {
  sedentary: { label: 'Mostly sitting', hint: 'Desk job, little exercise', factor: 1.2 },
  light: { label: 'Lightly active', hint: 'Exercise 1–3 days a week', factor: 1.375 },
  moderate: { label: 'Active', hint: 'Exercise 3–5 days a week', factor: 1.55 },
  active: { label: 'Very active', hint: 'Hard exercise 6–7 days a week', factor: 1.725 },
  very_active: { label: 'Extremely active', hint: 'Physical job plus training', factor: 1.9 },
}

export const GOALS: Record<Goal, { label: string; change: number }> = {
  lose_fat: { label: 'Lose fat', change: -500 },
  maintain: { label: 'Maintain', change: 0 },
  build_muscle: { label: 'Build muscle', change: 300 },
}

const MIN_CALORIES: Record<Sex, number> = { male: 1500, female: 1200 }

export const LB_PER_KG = 2.20462
export const kgToLb = (kg: number) => Math.round(kg * LB_PER_KG * 10) / 10
export const lbToKg = (lb: number) => Math.round((lb / LB_PER_KG) * 10) / 10
export const cmToFtIn = (cm: number) => {
  const inches = Math.round(cm / 2.54)
  return { ft: Math.floor(inches / 12), in: inches % 12 }
}
export const ftInToCm = (ft: number, inch: number) => Math.round((ft * 12 + inch) * 2.54 * 10) / 10

/** Calculated targets, or null if body stats are missing. `weightKg` = latest logged weight if any. */
export function calculatedTargets(g: NutritionGoal, weightKg: number | null, year = new Date().getFullYear()): Targets | null {
  const kg = weightKg ?? g.weight_kg
  if (!g.sex || !g.birth_year || !g.height_cm || !kg) return null
  const age = year - g.birth_year
  const resting = 10 * kg + 6.25 * Number(g.height_cm) - 5 * age + (g.sex === 'male' ? 5 : -161)
  const burn = resting * ACTIVITY[g.activity].factor
  const calories = Math.max(MIN_CALORIES[g.sex], Math.round((burn + GOALS[g.goal].change) / 10) * 10)
  const protein = Math.round(kg * LB_PER_KG * (g.goal === 'maintain' ? 0.8 : 1))
  const fat = Math.round((calories * 0.27) / 9)
  const carbs = Math.max(0, Math.round((calories - protein * 4 - fat * 9) / 4))
  return { calories, protein, carbs, fat }
}

/** The targets in use: your own numbers where set, calculated ones elsewhere. */
export function targetsFor(g: NutritionGoal, weightKg: number | null): Targets | null {
  const calc = calculatedTargets(g, weightKg)
  const calories = g.custom_calories ?? calc?.calories
  if (!calories) return null
  // With your own calories but no macros, macros follow the same split as calculated ones.
  const kg = weightKg ?? g.weight_kg
  const protein = g.custom_protein ?? calc?.protein ?? (kg ? Math.round(kg * LB_PER_KG) : Math.round((calories * 0.3) / 4))
  const fat = g.custom_fat ?? Math.round((calories * 0.27) / 9)
  const carbs = g.custom_carbs ?? Math.max(0, Math.round((calories - protein * 4 - fat * 9) / 4))
  return { calories, protein, carbs, fat }
}
