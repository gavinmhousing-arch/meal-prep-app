import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Thumb from '../../components/Thumb'
import { useSession } from '../../lib/session'
import type { Batch, Recipe } from '../../lib/types'
import { listRecipes } from '../meals/api'
import { macroLine, perContainer, scaleMacros } from '../meals/macros'
import { defaultServings, estLabel } from '../meals/servings'
import { createBatch, deleteBatch, getBatch, updateBatch } from './api'
import { dayLabel, isISODate, shortMeal, today, weekLabel, weekStart } from './dates'
import { mealsLabel } from './MealPlan'
import { mealsFor } from './planner'
import { autoCookDate, batchStorage } from './storage'


/** Add a meal to "This week's meals" (/plan/batch/new?week=), or change one (/plan/batch/:id). */
export default function BatchForm() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { household, members } = useSession()
  const people = Math.max(1, members.length)

  const [batch, setBatch] = useState<Batch | null>(null)
  const [recipes, setRecipes] = useState<Recipe[] | null>(null)
  const [recipeId, setRecipeId] = useState<string | null>(null)
  const [servings, setServings] = useState('')
  const [cookAuto, setCookAuto] = useState(true)
  const [cookDay, setCookDay] = useState('')
  const [fridgeDays, setFridgeDays] = useState('3')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(!!id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const week = batch?.week_start ?? weekStart(isISODate(params.get('week')) ? params.get('week')! : today())

  useEffect(() => {
    if (!id) listRecipes().then(setRecipes).catch((e) => setError(e.message))
  }, [id])

  useEffect(() => {
    if (!id) return
    getBatch(id)
      .then((b) => {
        if (!b) setError('This meal was removed.')
        setBatch(b)
        setServings(b?.servings ? String(b.servings) : '')
        setCookAuto(!b?.cook_date)
        setCookDay(b?.cook_date ?? autoCookDate(b?.entries) ?? b?.week_start ?? '')
        setFridgeDays(String(b?.fridge_days ?? 3))
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [id])

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (recipes ?? [])
      .filter((r) => !q || [r.title, r.style, ...r.ingredients].join(' ').toLowerCase().includes(q))
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.title.localeCompare(b.title))
  }, [recipes, query])

  const chosen = recipes?.find((r) => r.id === recipeId)
  const recipe = batch?.recipe ?? chosen ?? null
  const container = recipe ? perContainer(recipe) : null
  const n = parseInt(servings, 10)
  const servingsValue = Number.isFinite(n) && n >= 1 && n <= 200 ? n : null
  const meals = mealsFor(servingsValue, people)
  const back = `/plan?week=${week}`
  const f = parseInt(fridgeDays, 10)
  const fridgeValue = Number.isFinite(f) && f >= 1 && f <= 7 ? f : 3
  const cookValue = cookAuto || !isISODate(cookDay) ? null : cookDay
  const preview = batchStorage({ cook_date: cookValue, entries: batch?.entries, fridge_days: fridgeValue })

  async function save() {
    if (!household || !servingsValue || (!id && !recipeId)) return
    setBusy(true)
    setError(null)
    try {
      const extra = { cook_date: cookValue, fridge_days: fridgeValue }
      if (id) await updateBatch(id, { servings: servingsValue, ...extra })
      else await createBatch(household.id, recipeId!, servingsValue, week, extra)
      navigate(back, { replace: true })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  async function remove() {
    if (!id) return
    const placed = batch?.entries?.length ?? 0
    const msg = placed ? `Remove this meal from the week? It also comes off ${mealsLabel(placed)} on the plan.` : 'Remove this meal from the week?'
    if (!confirm(msg)) return
    setBusy(true)
    try {
      await deleteBatch(id)
      navigate(back, { replace: true })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  if (loading) return <div className="app center muted"><span className="spinner" /></div>

  return (
    <div className="app stack">
      <div className="page-header">
        <button className="btn ghost" style={{ paddingLeft: 0 }} onClick={() => navigate(-1)}>‹ Back</button>
        <h2 style={{ margin: 0 }}>{id ? 'Meal this week' : 'Add a meal'}</h2>
        <span style={{ width: 60 }} />
      </div>
      <p className="muted small" style={{ margin: 0 }}>For the week of {weekLabel(week)}</p>

      {error && <div className="notice error">{error}</div>}

      {recipe && (
        <div className="card stack">
          <div className="plan-item" style={{ cursor: 'default' }}>
            <Thumb src={recipe.thumbnail_url} style={recipe.style} className="plan-thumb" />
            <div className="grow"><div className="plan-item-title">{recipe.title}</div></div>
            {!id && <button className="btn secondary" onClick={() => setRecipeId(null)}>Change</button>}
          </div>
          <div>
            <label htmlFor="batch-servings">How many servings will you make?</label>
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
            {recipe.est_servings && (
              <p className="small est-servings" style={{ margin: '6px 0 0' }}>
                Estimated from the ingredients: {estLabel(recipe.est_servings)} meal-prep servings.
              </p>
            )}
            {servingsValue && (
              <p className="small muted" style={{ margin: '6px 0 0' }}>
                {meals > 0
                  ? `Enough for ${mealsLabel(meals)} for ${people === 1 ? 'you' : `the ${people} of you`} (1 serving each).`
                  : `Not quite enough for one meal for the ${people} of you.`}
                {servingsValue % people ? ` ${servingsValue % people} serving left over.` : ''}
              </p>
            )}
            {container && (
              <div className="macros" style={{ marginTop: 8 }}>
                <div className="small"><b>Per serving{container.exact ? '' : ' (converted, est.)'}:</b> {macroLine(container.macros)}</div>
                {servingsValue && servingsValue > 1 && (
                  <div className="small muted">All {servingsValue} servings: {macroLine(scaleMacros(container.macros, servingsValue))}</div>
                )}
                {!container.exact && (
                  <div className="small muted">
                    The recipe's macros are for its own servings ({recipe.servings}); these are worked out for
                    {' '}{estLabel(recipe.est_servings!)} meal-prep servings from the same food.
                  </div>
                )}
              </div>
            )}
          </div>
          {batch?.entries && batch.entries.length > 0 && (
            <p className="small muted" style={{ margin: 0 }}>
              On the plan for {batch.entries.map((e) => shortMeal(e.plan_date, e.slot)).join(', ')}.
            </p>
          )}
          <div>
            <label>Cook day</label>
            <div className="segmented">
              <button className={cookAuto ? 'active' : ''} onClick={() => setCookAuto(true)}>Automatic</button>
              <button
                className={!cookAuto ? 'active' : ''}
                onClick={() => {
                  setCookAuto(false)
                  if (!isISODate(cookDay)) setCookDay(preview.cook ?? week)
                }}
              >
                Pick a day
              </button>
            </div>
            {!cookAuto && (
              <input type="date" style={{ marginTop: 8 }} value={cookDay} onChange={(e) => setCookDay(e.target.value)} />
            )}
            <p className="small muted" style={{ margin: '6px 0 0' }}>
              {cookAuto
                ? preview.cook
                  ? `${dayLabel(preview.cook)}, the day of its first meal. Plan my week makes that day’s dinner this meal.`
                  : 'Plan my week picks a day and makes that day’s dinner this meal.'
                : 'Plan my week makes this day’s dinner this meal, and you’ll see a cook reminder.'}
            </p>
          </div>
          <div>
            <label htmlFor="fridge-days">Keeps in the fridge for (days)</label>
            <input
              id="fridge-days"
              type="number"
              inputMode="numeric"
              min={1}
              max={7}
              value={fridgeDays}
              onChange={(e) => setFridgeDays(e.target.value)}
            />
            {preview.frozen.length > 0 && (
              <p className="small frozen" style={{ margin: '6px 0 0' }}>
                ❄️ Freeze {preview.frozen.length} {preview.frozen.length === 1 ? 'portion' : 'portions'} on the cook day, for{' '}
                {preview.frozen.map((m) => shortMeal(m.plan_date, m.slot)).join(', ')}.
              </p>
            )}
            {preview.early.length > 0 && (
              <p className="small batch-status warn" style={{ margin: '6px 0 0' }}>
                {preview.early.map((m) => shortMeal(m.plan_date, m.slot)).join(', ')} {preview.early.length === 1 ? 'is' : 'are'} before the cook day.
              </p>
            )}
          </div>
        </div>
      )}

      {!recipe && !id && (
        <div className="card stack">
          <label style={{ margin: 0 }}>Which meal are you making?</label>
          {!recipes && <p className="center muted"><span className="spinner" /></p>}
          {recipes && recipes.length === 0 && <p className="muted small">No saved meals yet. Save one on the Meals tab first.</p>}
          {recipes && recipes.length > 0 && (
            <>
              <input type="search" placeholder="Search your meals" value={query} onChange={(e) => setQuery(e.target.value)} />
              <div className="pick-list">
                {matches.map((r) => (
                  <button
                    key={r.id}
                    className="plan-item"
                    onClick={() => {
                      setRecipeId(r.id)
                      setServings(defaultServings(r))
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
      )}

      {recipe && (
        <button className="btn block" disabled={!servingsValue || busy} onClick={save}>
          {busy ? <span className="spinner" /> : id ? 'Save' : 'Add to this week'}
        </button>
      )}
      {id && batch && <Link to={`/meals/${batch.recipe_id}`} className="btn secondary block">Open recipe</Link>}
      {id && <button className="btn danger block" disabled={busy} onClick={remove}>Remove from this week</button>}
    </div>
  )
}
