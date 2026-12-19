import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Thumb from '../../components/Thumb'
import { useSession } from '../../lib/session'
import type { Batch, MealSlot, PlanEntry, Recipe } from '../../lib/types'
import { listRecipes } from '../meals/api'
import { defaultServings, estLabel } from '../meals/servings'
import {
  addPlanEntry, createBatch, deletePlanEntry, getPlanEntry, listBatches, listBatchesForWeeks, setBatchServings, updatePlanEntry,
} from './api'
import { addDays, isISODate, shortMeal, today, weekStart } from './dates'
import { mealsLabel, SLOTS } from './MealPlan'

const QUICK_TEXT = ['Leftovers', 'Eat out', 'Takeout', 'Skip']

/** What the meal is: part of a batch you're already making, a new batch of a recipe, or nothing picked yet. */
type Choice = { kind: 'batch'; batchId: string } | { kind: 'new'; recipeId: string } | null


/**
 * Add a meal to the plan, or change/remove one already planned.
 * Opened from the plan (date + slot filled in), from a meal's page
 * (recipe filled in), or by tapping a planned meal (/plan/entry/:id).
 */
export default function PlanEntryForm() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { household } = useSession()
  const presetRecipe = params.get('recipe')

  const [date, setDate] = useState(isISODate(params.get('date')) ? params.get('date')! : today())
  const [slot, setSlot] = useState<MealSlot>(params.get('slot') === 'lunch' ? 'lunch' : 'dinner')
  const [mode, setMode] = useState<'recipe' | 'text'>('recipe')
  const [choice, setChoice] = useState<Choice>(presetRecipe ? { kind: 'new', recipeId: presetRecipe } : null)
  const [servings, setServings] = useState('')
  const [label, setLabel] = useState('')
  const [picking, setPicking] = useState(!presetRecipe)
  const [query, setQuery] = useState('')

  const [entry, setEntry] = useState<PlanEntry | null>(null)
  const [recipes, setRecipes] = useState<Recipe[] | null>(null)
  const [nearby, setNearby] = useState<Batch[]>([])
  const [ownBatch, setOwnBatch] = useState<Batch | null>(null)
  const [loadingEntry, setLoadingEntry] = useState(!!id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    listRecipes().then(setRecipes).catch((e) => setError(e.message))
  }, [])

  // The planned meal being edited, and its batch.
  useEffect(() => {
    if (!id) return
    getPlanEntry(id)
      .then(async (e) => {
        if (!e) {
          setError('This planned meal was removed.')
          return
        }
        setEntry(e)
        setDate(e.plan_date)
        setSlot(e.slot)
        setLabel(e.label ?? '')
        if (e.batch_id) {
          const [b] = await listBatches([e.batch_id])
          setOwnBatch(b ?? null)
          setChoice({ kind: 'batch', batchId: e.batch_id })
          setServings(b?.servings ? String(b.servings) : '')
          setPicking(false)
        } else {
          setMode('text')
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoadingEntry(false))
  }, [id])

  // Batches cooked for this week or last week.
  useEffect(() => {
    if (!isISODate(date)) return
    let current = true
    listBatchesForWeeks(addDays(weekStart(date), -7), weekStart(date))
      .then((b) => current && setNearby(b))
      .catch(() => current && setNearby([]))
    return () => {
      current = false
    }
  }, [date])

  const batches = useMemo(() => {
    const list = ownBatch && !nearby.some((b) => b.id === ownBatch.id) ? [ownBatch, ...nearby] : nearby
    return list.filter((b) => b.recipe)
  }, [nearby, ownBatch])

  const chosenBatch = choice?.kind === 'batch' ? batches.find((b) => b.id === choice.batchId) ?? null : null
  const chosenRecipe = choice?.kind === 'new' ? recipes?.find((r) => r.id === choice.recipeId) : undefined
  const sameRecipeBatch = chosenRecipe ? batches.find((b) => b.recipe_id === chosenRecipe.id) : undefined

  // A new batch starts with the recipe's own servings.
  useEffect(() => {
    if (choice?.kind === 'new' && chosenRecipe) setServings(defaultServings(chosenRecipe))
  }, [choice, chosenRecipe])

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (recipes ?? [])
      .filter((r) => !q || [r.title, r.style, ...r.ingredients].join(' ').toLowerCase().includes(q))
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.title.localeCompare(b.title))
  }, [recipes, query])

  // Meals the chosen batch covers, other than this one.
  const otherMeals = (chosenBatch?.entries ?? []).filter((e) => e.id !== id)
  const canSave = isISODate(date) && (mode === 'recipe' ? !!choice : label.trim() !== '')

  function pickBatch(b: Batch) {
    setChoice({ kind: 'batch', batchId: b.id })
    setServings(b.servings ? String(b.servings) : '')
    setPicking(false)
  }

  async function save() {
    if (!household || !canSave) return
    const n = parseInt(servings, 10)
    const servingsValue = Number.isFinite(n) && n >= 1 && n <= 200 ? n : null
    setBusy(true)
    setError(null)
    try {
      let batchId: string | null = null
      if (mode === 'recipe' && choice?.kind === 'new') {
        batchId = await createBatch(household.id, choice.recipeId, servingsValue, weekStart(date))
      } else if (mode === 'recipe' && choice?.kind === 'batch') {
        batchId = choice.batchId
        if (servingsValue !== (chosenBatch?.servings ?? null)) await setBatchServings(batchId, servingsValue)
      }
      const draft = { plan_date: date, slot, batch_id: batchId, label: mode === 'text' ? label.trim() : null }
      if (id) await updatePlanEntry(id, draft)
      else await addPlanEntry(household.id, draft)
      navigate(`/plan?week=${weekStart(date)}`, { replace: true })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  async function remove() {
    if (!id || !confirm('Remove this from the plan?')) return
    setBusy(true)
    try {
      await deletePlanEntry(id)
      navigate(`/plan?week=${weekStart(entry?.plan_date ?? date)}`, { replace: true })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  if (loadingEntry) return <div className="app center muted"><span className="spinner" /></div>

  const servingsInput = (
    <div>
      <label htmlFor="batch-servings">
        Servings this batch makes <span className="muted" style={{ fontWeight: 400 }}>(optional)</span>
      </label>
      <input
        id="batch-servings"
        type="number"
        inputMode="numeric"
        min={1}
        max={200}
        placeholder="e.g. 10"
        value={servings}
        onChange={(e) => setServings(e.target.value)}
      />
      {(chosenBatch?.recipe?.est_servings ?? chosenRecipe?.est_servings) && (
        <p className="small est-servings" style={{ margin: '6px 0 0' }}>
          Estimated from the ingredients: {estLabel((chosenBatch?.recipe?.est_servings ?? chosenRecipe?.est_servings)!)} meal-prep servings.
        </p>
      )}
      {chosenBatch && otherMeals.length > 0 && (
        <p className="small muted" style={{ margin: '6px 0 0' }}>
          This batch also covers {otherMeals.map((e) => shortMeal(e.plan_date, e.slot)).join(', ')}. Changing servings changes it for all of them.
        </p>
      )}
    </div>
  )

  return (
    <div className="app stack">
      <div className="page-header">
        <button className="btn ghost" style={{ paddingLeft: 0 }} onClick={() => navigate(-1)}>‹ Back</button>
        <h2 style={{ margin: 0 }}>{id ? 'Planned meal' : 'Add to plan'}</h2>
        <span style={{ width: 60 }} />
      </div>

      {error && <div className="notice error">{error}</div>}

      <div className="card stack">
        <div>
          <label htmlFor="plan-date">Day</label>
          <input id="plan-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <label>Meal</label>
          <div className="segmented">
            {SLOTS.map((s) => (
              <button key={s.id} className={slot === s.id ? 'active' : ''} onClick={() => setSlot(s.id)}>{s.label}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="card stack">
        <div className="segmented">
          <button className={mode === 'recipe' ? 'active' : ''} onClick={() => setMode('recipe')}>Saved meal</button>
          <button className={mode === 'text' ? 'active' : ''} onClick={() => setMode('text')}>Something else</button>
        </div>

        {mode === 'text' && (
          <>
            <input placeholder="Leftovers, eat out, pizza night…" value={label} onChange={(e) => setLabel(e.target.value)} />
            <div className="row wrap">
              {QUICK_TEXT.map((t) => (
                <button key={t} className={`chip ${label === t ? 'active' : ''}`} onClick={() => setLabel(t)}>{t}</button>
              ))}
            </div>
          </>
        )}

        {/* The chosen batch or recipe */}
        {mode === 'recipe' && !picking && (chosenBatch || chosenRecipe) && (
          <>
            <div className="plan-item" style={{ cursor: 'default' }}>
              {chosenBatch ? (
                <Thumb src={chosenBatch.recipe!.thumbnail_url} style={chosenBatch.recipe!.style} className="plan-thumb" />
              ) : (
                <Thumb src={chosenRecipe!.thumbnail_url} style={chosenRecipe!.style} className="plan-thumb" />
              )}
              <div className="grow">
                <div className="plan-item-title">{chosenBatch ? chosenBatch.recipe!.title : chosenRecipe!.title}</div>
                <div className="small muted">{chosenBatch ? 'From a batch you’re making' : 'New batch'}</div>
              </div>
              <button className="btn secondary" onClick={() => setPicking(true)}>Change</button>
            </div>
            {sameRecipeBatch && (
              <div className="notice warn">
                You’re already making this{sameRecipeBatch.entries?.length
                  ? ` for ${sameRecipeBatch.entries.map((e) => shortMeal(e.plan_date, e.slot)).join(', ')}`
                  : ' this week'}.{' '}
                <button className="btn ghost" style={{ padding: 0 }} onClick={() => pickBatch(sameRecipeBatch)}>Use that batch</button>
              </div>
            )}
            {servingsInput}
          </>
        )}

        {/* Picking: batches already planned nearby, then all saved meals */}
        {mode === 'recipe' && (picking || (!chosenBatch && !chosenRecipe)) && (
          <>
            {batches.length > 0 && (
              <div>
                <label>Use a batch you’re already making</label>
                <div className="pick-list" style={{ maxHeight: 'none' }}>
                  {batches.map((b) => (
                    <button key={b.id} className={`plan-item ${chosenBatch?.id === b.id ? 'selected' : ''}`} onClick={() => pickBatch(b)}>
                      <Thumb src={b.recipe!.thumbnail_url} style={b.recipe!.style} className="plan-thumb" />
                      <div className="grow">
                        <div className="plan-item-title">{b.recipe!.title}</div>
                        <div className="small muted">
                          {b.servings ? `${b.servings} servings · ` : ''}
                          {b.entries?.length
                            ? `${mealsLabel(b.entries.length)}: ${b.entries.map((e) => shortMeal(e.plan_date, e.slot)).join(', ')}`
                            : 'not on the plan yet'}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label>{batches.length > 0 ? 'Or cook a new batch' : 'Pick a meal to cook'}</label>
              {!recipes && <p className="center muted"><span className="spinner" /></p>}
              {recipes && recipes.length === 0 && (
                <p className="muted small">No saved meals yet. Save one on the Meals tab, or choose "Something else".</p>
              )}
              {recipes && recipes.length > 0 && (
                <>
                  <input type="search" placeholder="Search your meals" value={query} onChange={(e) => setQuery(e.target.value)} />
                  <div className="pick-list" style={{ marginTop: 8 }}>
                    {matches.map((r) => (
                      <button
                        key={r.id}
                        className={`plan-item ${chosenRecipe?.id === r.id ? 'selected' : ''}`}
                        onClick={() => {
                          setChoice({ kind: 'new', recipeId: r.id })
                          setPicking(false)
                        }}
                      >
                        <Thumb src={r.thumbnail_url} style={r.style} className="plan-thumb" />
                        <div className="grow">
                          <div className="plan-item-title">{r.favorite ? '★ ' : ''}{r.title}</div>
                          <div className="small muted">
                            {r.style}{r.est_servings ? ` · ${estLabel(r.est_servings)} servings (est.)` : r.servings ? ` · ${r.servings}` : ''}
                          </div>
                        </div>
                      </button>
                    ))}
                    {matches.length === 0 && <p className="center muted small">No meals match.</p>}
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </div>

      <button className="btn block" disabled={!canSave || busy} onClick={save}>
        {busy ? <span className="spinner" /> : id ? 'Save changes' : 'Add to plan'}
      </button>

      {id && entry?.batch?.recipe_id && (
        <Link to={`/meals/${entry.batch.recipe_id}`} className="btn secondary block">Open recipe</Link>
      )}
      {id && <button className="btn danger block" disabled={busy} onClick={remove}>Remove from plan</button>}
    </div>
  )
}
