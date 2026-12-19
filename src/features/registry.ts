/**
 * The app's sections, shown in the bottom tab bar.
 *
 * To add a new section later (e.g. Meal Plan, Grocery List, Calories, Workouts):
 *   1. Make a folder in src/features/<name>/ with its screens.
 *   2. Add its routes in src/App.tsx.
 *   3. Add an entry here so it gets a tab.
 * Every section shares the same login and household.
 */
export interface Section {
  path: string
  label: string
  icon: string
}

export const sections: Section[] = [
  { path: '/', label: 'Meals', icon: '🍱' },
  { path: '/plan', label: 'Plan', icon: '🗓️' },
  { path: '/grocery', label: 'Grocery', icon: '🛒' },
  { path: '/track', label: 'Track', icon: '📊' },
  // { path: '/fitness', label: 'Fitness', icon: '💪' },
  { path: '/settings', label: 'Settings', icon: '⚙️' },
]
