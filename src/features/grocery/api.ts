import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import type { GroceryItem, GroceryList } from '../../lib/types'
import type { TripRecipe } from './trip'

export interface BuiltItem {
  name: string
  amount: string
  section: string
  staple: boolean
  for_meals: string[]
}

export async function getList(trip: string): Promise<GroceryList | null> {
  const { data, error } = await supabase.from('grocery_lists').select('*').eq('trip_date', trip).maybeSingle()
  if (error) throw error
  return data as GroceryList | null
}

export async function listItems(listId: string): Promise<GroceryItem[]> {
  const { data, error } = await supabase.from('grocery_items').select('*').eq('list_id', listId).order('sort').order('created_at')
  if (error) throw error
  return data as GroceryItem[]
}

/** Asks the recipe reader to combine the trip's recipes into one shopping list. */
export async function buildItems(recipes: TripRecipe[]): Promise<BuiltItem[]> {
  const body = { mode: 'grocery', recipes: recipes.map((r) => ({ title: r.title, ingredients: r.ingredients, scale: r.scale })) }
  const { data, error } = await supabase.functions.invoke('extract-recipe', { body })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const b = await error.context.json().catch(() => null)
      throw new Error(b?.error ?? 'Couldn’t build the grocery list. Try again.')
    }
    throw new Error("Couldn't reach the recipe reader. Check your connection and try again.")
  }
  return (data as { items: BuiltItem[] }).items ?? []
}

const key = (name: string) => name.trim().toLowerCase()

/**
 * Saves a freshly built list for a trip. On an update, items added by hand are
 * kept, checkmarks carry over to items with the same name, and items that weren't
 * on the list before are marked new.
 */
export async function saveList(
  householdId: string,
  trip: string,
  coversTo: string,
  signature: string,
  built: BuiltItem[],
  existing: GroceryList | null,
  previous: GroceryItem[],
): Promise<GroceryList> {
  const { data: list, error } = existing
    ? await supabase
        .from('grocery_lists')
        .update({ plan_signature: signature, covers_to: coversTo, built_at: new Date().toISOString() })
        .eq('id', existing.id)
        .select()
        .single()
    : await supabase
        .from('grocery_lists')
        .insert({ household_id: householdId, trip_date: trip, covers_to: coversTo, plan_signature: signature })
        .select()
        .single()
  if (error) throw error

  const before = new Map(previous.filter((i) => !i.manual).map((i) => [key(i.name), i]))
  const rows = built.map((b, i) => {
    const old = before.get(key(b.name))
    return {
      household_id: householdId,
      list_id: list.id,
      name: b.name,
      amount: b.amount || null,
      section: b.section || 'Other',
      for_meals: b.for_meals ?? [],
      is_staple: !!b.staple,
      manual: false,
      is_new: !!existing && !old,
      checked: old?.checked ?? false,
      checked_by: old?.checked_by ?? null,
      sort: i,
    }
  })

  const stale = previous.filter((i) => !i.manual).map((i) => i.id)
  if (stale.length) {
    const { error: e } = await supabase.from('grocery_items').delete().in('id', stale)
    if (e) throw e
  }
  if (rows.length) {
    const { error: e } = await supabase.from('grocery_items').insert(rows)
    if (e) throw e
  }
  return list as GroceryList
}

export async function setChecked(id: string, checked: boolean, userId: string | null): Promise<void> {
  const { error } = await supabase.from('grocery_items').update({ checked, checked_by: checked ? userId : null }).eq('id', id)
  if (error) throw error
}

export async function addItem(householdId: string, listId: string, name: string): Promise<void> {
  const { error } = await supabase
    .from('grocery_items')
    .insert({ household_id: householdId, list_id: listId, name: name.trim(), manual: true, section: 'Added by you', sort: -1 })
  if (error) throw error
}

export async function deleteItem(id: string): Promise<void> {
  const { error } = await supabase.from('grocery_items').delete().eq('id', id)
  if (error) throw error
}

/** Creates an empty list for a trip, so items can be added by hand before it's built. */
export async function createEmptyList(householdId: string, trip: string, coversTo: string): Promise<GroceryList> {
  const { data, error } = await supabase
    .from('grocery_lists')
    .insert({ household_id: householdId, trip_date: trip, covers_to: coversTo, plan_signature: null })
    .select()
    .single()
  if (error) throw error
  return data as GroceryList
}

/** Calls `onChange` whenever anyone in the household changes an item on this list. */
export function watchItems(listId: string, onChange: () => void): () => void {
  const channel = supabase
    .channel(`grocery-${listId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'grocery_items', filter: `list_id=eq.${listId}` }, onChange)
    .subscribe()
  return () => {
    supabase.removeChannel(channel)
  }
}
