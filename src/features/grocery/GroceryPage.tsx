import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useSession } from '../../lib/session'
import type { Batch, GroceryItem, GroceryList, Recipe } from '../../lib/types'
import { listRecipes } from '../meals/api'
import { listBatchesForWeeks } from '../plan/api'
import { addDays, dayLabel, isISODate } from '../plan/dates'
import {
  addItem, buildItems, createEmptyList, deleteItem, getList, listItems, saveList, setChecked, watchItems,
} from './api'
import { batchesForTrip, DAY_NAMES, defaultTrip, planSignature, tripEnd, tripRecipes, TRIP_DAYS } from './trip'

const SECTION_ORDER = [
  'Added by you', 'Produce', 'Meat & Seafood', 'Dairy & Eggs', 'Bakery', 'Pantry', 'Canned & Jarred',
  'Spices & Seasonings', 'Frozen', 'Other',
]

export default function GroceryPage() {
  const { household, session } = useSession()
  const shopDay = household?.shop_day ?? 0
  const [params, setParams] = useSearchParams()
  const current = defaultTrip(shopDay)
  const asked = params.get('trip')
  const trip = isISODate(asked) && new Date(asked + 'T00:00').getDay() === shopDay ? asked : current
  const end = tripEnd(trip)

  const [list, setList] = useState<GroceryList | null>(null)
  const [items, setItems] = useState<GroceryItem[]>([])
  const [batches, setBatches] = useState<Batch[] | null>(null)
  const [recipes, setRecipes] = useState<Map<string, Recipe>>(new Map())
  const [building, setBuilding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [newItem, setNewItem] = useState('')
  const [showStaples, setShowStaples] = useState(false)
  const listRef = useRef<GroceryList | null>(null)
  listRef.current = list

  const load = useCallback(async () => {
    const [l, b, r] = await Promise.all([
      getList(trip),
      listBatchesForWeeks(addDays(trip, -TRIP_DAYS), addDays(trip, TRIP_DAYS)),
      listRecipes(),
    ])
    return { l, b: batchesForTrip(b, trip), r: new Map(r.map((x) => [x.id, x])), its: l ? await listItems(l.id) : [] }
  }, [trip])

  useEffect(() => {
    let live = true
    setBatches(null)
    setList(null)
    setItems([])
    setError(null)
    load()
      .then(({ l, b, r, its }) => {
        if (!live) return
        setList(l)
        setBatches(b)
        setRecipes(r)
        setItems(its)
      })
      .catch((e) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [load])

  // Live updates from the other phone.
  useEffect(() => {
    if (!list) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = watchItems(list.id, () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (listRef.current) listItems(listRef.current.id).then(setItems).catch(() => {})
      }, 250)
    })
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [list])

  const tripList = useMemo(() => tripRecipes(batches ?? [], recipes), [batches, recipes])
  const signature = planSignature(tripList)
  const built = !!list?.plan_signature
  const changed = built && list!.plan_signature !== signature
  const missingIngredients = (batches ?? []).filter((b) => !recipes.get(b.recipe_id)?.ingredients.length)

  async function build() {
    if (!household || !tripList.length) return
    setBuilding(true)
    setError(null)
    try {
      const made = await buildItems(tripList)
      const saved = await saveList(household.id, trip, end, signature, made, list, items)
      setList(saved)
      setItems(await listItems(saved.id))
    } catch (e) {
      setError((e as Error).message)
    }
    setBuilding(false)
  }

  async function toggle(item: GroceryItem) {
    const next = !item.checked
    setItems((xs) => xs.map((x) => (x.id === item.id ? { ...x, checked: next } : x)))
    try {
      await setChecked(item.id, next, session?.user.id ?? null)
    } catch (e) {
      setError((e as Error).message)
      setItems((xs) => xs.map((x) => (x.id === item.id ? { ...x, checked: !next } : x)))
    }
  }

  async function add() {
    if (!household || !newItem.trim()) return
    try {
      const l = list ?? (await createEmptyList(household.id, trip, end))
      if (!list) setList(l)
      await addItem(household.id, l.id, newItem)
      setNewItem('')
      setItems(await listItems(l.id))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function remove(item: GroceryItem) {
    setItems((xs) => xs.filter((x) => x.id !== item.id))
    await deleteItem(item.id).catch((e) => setError(e.message))
  }

  function goTo(t: string) {
    setParams(t === current ? {} : { trip: t }, { replace: true })
  }

  const main = items.filter((i) => !i.is_staple)
  const staples = items.filter((i) => i.is_staple)
  const sections = SECTION_ORDER.concat(Array.from(new Set(main.map((i) => i.section))).filter((s) => !SECTION_ORDER.includes(s)))
    .map((s) => ({ section: s, items: main.filter((i) => i.section === s).sort((a, b) => Number(a.checked) - Number(b.checked)) }))
    .filter((g) => g.items.length)
  const done = main.filter((i) => i.checked).length

  return (
    <div className="app">
      <div className="page-header">
        <h1>Grocery list</h1>
        {main.length > 0 && <span className="muted small">{done} of {main.length} got</span>}
      </div>

      <div className="week-nav">
        <button className="icon-btn" aria-label="Previous trip" onClick={() => goTo(addDays(trip, -TRIP_DAYS))}>‹</button>
        <div className="center">
          <div className="week-title">Shopping {dayLabel(trip)}</div>
          {trip === current ? (
            <div className="small muted">For meals cooked {dayLabel(trip)} – {dayLabel(end)}</div>
          ) : (
            <button className="btn ghost small" style={{ padding: 0 }} onClick={() => goTo(current)}>Back to this trip</button>
          )}
        </div>
        <button className="icon-btn" aria-label="Next trip" onClick={() => goTo(addDays(trip, TRIP_DAYS))}>›</button>
      </div>

      {error && <div className="notice error" style={{ marginBottom: 12 }}>{error}</div>}
      {!batches && !error && <p className="center muted"><span className="spinner" /></p>}

      {batches && (
        <section className="card plan-day">
          <h3>Meals on this trip</h3>
          {batches.length === 0 ? (
            <p className="small muted" style={{ margin: '4px 0 8px' }}>
              No meals are planned to be cooked {dayLabel(trip)} – {dayLabel(end)}. Add them on the{' '}
              <Link to={`/plan?week=${trip}`}>Plan</Link> tab first.
            </p>
          ) : (
            <ul className="trip-meals">
              {batches.map((b) => {
                const r = recipes.get(b.recipe_id)
                const t = tripList.find((x) => x.batchId === b.id)
                return (
                  <li key={b.id}>
                    <span className="grow">{r?.title ?? 'Meal'}</span>
                    <span className="small muted">
                      {b.servings ? `${b.servings} servings` : 'servings not set'}
                      {t && t.scale !== 1 ? ` · ${t.scale}× recipe` : ''}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
          {missingIngredients.length > 0 && (
            <p className="small batch-status warn" style={{ margin: '6px 0 0' }}>
              {missingIngredients.map((b) => recipes.get(b.recipe_id)?.title ?? 'A meal').join(', ')}{' '}
              {missingIngredients.length === 1 ? 'has' : 'have'} no ingredients saved, so {missingIngredients.length === 1 ? 'it isn’t' : 'they aren’t'} on the list.
            </p>
          )}
          {tripList.length > 0 && (!built || changed) && (
            <>
              {changed && <div className="notice warn" style={{ marginTop: 10 }}>The meal plan changed since this list was made.</div>}
              <button className="btn block" style={{ marginTop: 10 }} disabled={building} onClick={build}>
                {building ? <><span className="spinner" /> Building the list…</> : changed ? 'Update list' : 'Build grocery list'}
              </button>
              <p className="small muted center" style={{ margin: '6px 0 0' }}>
                {changed ? 'Keeps your checkmarks and anything you added. ' : ''}About 2–5¢ each time.
              </p>
            </>
          )}
        </section>
      )}

      {batches && (
        <div className="row" style={{ margin: '4px 0 14px' }}>
          <input
            placeholder="Add an item (paper towels, coffee…)"
            value={newItem}
            onChange={(e) => setNewItem(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
          />
          <button className="btn secondary" disabled={!newItem.trim()} onClick={add}>Add</button>
        </div>
      )}

      {sections.map(({ section, items: group }) => (
        <section key={section} className="card plan-day">
          <h3>{section}</h3>
          <ul className="grocery">
            {group.map((i) => <Item key={i.id} item={i} onToggle={toggle} onRemove={remove} />)}
          </ul>
        </section>
      ))}

      {staples.length > 0 && (
        <section className="card plan-day">
          <button className="staples-toggle" onClick={() => setShowStaples((v) => !v)}>
            <h3 style={{ margin: 0 }}>Check you have ({staples.filter((s) => !s.checked).length})</h3>
            <span className="muted">{showStaples ? '▾' : '▸'}</span>
          </button>
          {showStaples && (
            <>
              <p className="small muted" style={{ margin: '4px 0 6px' }}>Pantry staples these meals use. Tick anything you need to buy.</p>
              <ul className="grocery">
                {staples.map((i) => <Item key={i.id} item={i} onToggle={toggle} onRemove={remove} />)}
              </ul>
            </>
          )}
        </section>
      )}

      <p className="small muted center">
        You shop on {DAY_NAMES[shopDay]}s. <Link to="/settings">Change</Link>
      </p>
    </div>
  )
}

function Item({ item, onToggle, onRemove }: {
  item: GroceryItem
  onToggle: (i: GroceryItem) => void
  onRemove: (i: GroceryItem) => void
}) {
  return (
    <li className={item.checked ? 'done' : ''}>
      <input type="checkbox" checked={item.checked} onChange={() => onToggle(item)} aria-label={item.name} />
      <div className="grow" onClick={() => onToggle(item)}>
        <div>
          <span className="grocery-name">{item.name}</span>
          {item.amount && <span className="grocery-amount"> · {item.amount}</span>}
          {item.is_new && !item.checked && <span className="tag" style={{ marginLeft: 6, fontSize: 11 }}>New</span>}
        </div>
        {item.for_meals.length > 0 && <div className="small muted">{item.for_meals.join(', ')}</div>}
      </div>
      {item.manual && <button className="icon-btn" aria-label={`Remove ${item.name}`} onClick={() => onRemove(item)}>✕</button>}
    </li>
  )
}
