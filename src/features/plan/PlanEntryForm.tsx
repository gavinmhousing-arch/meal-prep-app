import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Thumb from '../../components/Thumb'
import { useSession } from '../../lib/session'
import type { MealSlot, Recipe } from '../../lib/types'
import { listRecipes } from '../meals/api'
import { addPlanEntry, deletePlanEntry, getPlanEntry, updatePlanEntry } from './api'
import { isISODate, today, weekStart } from './dates'
import { SLOTS } from './MealPlan'

const QUICK_TEXT = ['Leftovers', 'Eat out', 'Takeout', 'Skip']

/**
 * Add a meal to the plan, or change/remove one already planned.
 * Opened from the plan (date + slot filled in), from a meal's page
 * (meal filled in), or by tapping a planned meal (/plan/entry/:id).
 */
export default function PlanEntryForm() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { household } = useSession()

  const [date, setDate] = useState(isISODate(params.get('date')) ? params.get('date')! : today())
  const [slot, setSlot] = useState<MealSlot>(params.get('slot') === 'lunch' ? 'lunch' : 'dinner')
  const [mode, setMode] = useState<'recipe' | 'text'>('recipe')
  const [recipeId, setRecipeId] = useState<string | null>(params.get('recipe'))
  const [label, setLabel] = useState('')
  const [servings, setServings] = useState('')
  const [recipes, setRecipes] = useState<Recipe[] | null>(null)
  const [query, setQuery] = useState('')
  const [picking, setPicking] = useState(!params.get('recipe'))
  const [loadingEntry, setLoadingEntry] = useState(!!id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    listRecipes().then(setRecipes).catch((e) => setError(e.message))
  }, [])

  useEffect(() => {
    if (!id) return
    getPlanEntry(id)
      .then((e) => {
        if (!e) {
          setError('This planned meal was removed.')
          return
        }
        setDate(e.plan_date)
        setSlot(e.slot)
        setRecipeId(e.recipe_id)
        setLabel(e.label ?? '')
        setMode(e.recipe_id ? 'recipe' : 'text')
        setPicking(!e.recipe_id)
        setServings(e.servings ? String(e.servings) : '')
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoadingEntry(false))
  }, [id])

  const selected = recipes?.find((r) => r.id === recipeId) ?? null

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (recipes ?? [])
      .filter((r) => !q || [r.title, r.style, ...r.ingredients].join(' ').toLowerCase().includes(q))
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.title.localeCompare(b.title))
  }, [recipes, query])

  const backTo = `/plan?week=${weekStart(isISODate(date) ? date : today())}`
  const canSave = isISODate(date) && (mode === 'recipe' ? !!recipeId : label.trim() !== '')

  async function save() {
    if (!household || !canSave) return
    const n = parseInt(servings, 10)
    const draft = {
      plan_date: date,
      slot,
      recipe_id: mode === 'recipe' ? recipeId : null,
      label: mode === 'text' ? label.trim() : null,
      servings: Number.isFinite(n) && n >= 1 && n <= 99 ? n : null,
    }
    setBusy(true)
    setError(null)
    try {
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
      navigate(backTo, { replace: true })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  if (loadingEntry) return <div className="app center muted"><span className="spinner" /></div>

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
        <div>
          <label htmlFor="plan-servings">Servings <span className="muted" style={{ fontWeight: 400 }}>(optional)</span></label>
          <input
            id="plan-servings"
            type="number"
            inputMode="numeric"
            min={1}
            max={99}
            placeholder="e.g. 4"
            value={servings}
            onChange={(e) => setServings(e.target.value)}
          />
        </div>
      </div>

      <div className="card stack">
        <div className="segmented">
          <button className={mode === 'recipe' ? 'active' : ''} onClick={() => setMode('recipe')}>Saved meal</button>
          <button className={mode === 'text' ? 'active' : ''} onClick={() => setMode('text')}>Something else</button>
        </div>

        {mode === 'text' && (
          <>
            <input
              placeholder="Leftovers, eat out, pizza night…"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
            <div className="row wrap">
              {QUICK_TEXT.map((t) => (
                <button key={t} className={`chip ${label === t ? 'active' : ''}`} onClick={() => setLabel(t)}>{t}</button>
              ))}
            </div>
          </>
        )}

        {mode === 'recipe' && selected && !picking && (
          <div className="plan-item" style={{ cursor: 'default' }}>
            <Thumb src={selected.thumbnail_url} style={selected.style} className="plan-thumb" />
            <div className="grow">
              <div className="plan-item-title">{selected.title}</div>
              <div className="small muted">{selected.style}{selected.servings ? ` · ${selected.servings}` : ''}</div>
            </div>
            <button className="btn secondary" onClick={() => setPicking(true)}>Change</button>
          </div>
        )}

        {mode === 'recipe' && (picking || !selected) && (
          <>
            {!recipes && <p className="center muted"><span className="spinner" /></p>}
            {recipes && recipes.length === 0 && (
              <p className="muted small">No saved meals yet. Save one on the Meals tab, or choose "Something else".</p>
            )}
            {recipes && recipes.length > 0 && (
              <>
                <input type="search" placeholder="Search your meals" value={query} onChange={(e) => setQuery(e.target.value)} />
                <div className="pick-list">
                  {matches.map((r) => (
                    <button
                      key={r.id}
                      className={`plan-item ${r.id === recipeId ? 'selected' : ''}`}
                      onClick={() => {
                        setRecipeId(r.id)
                        setPicking(false)
                      }}
                    >
                      <Thumb src={r.thumbnail_url} style={r.style} className="plan-thumb" />
                      <div className="grow">
                        <div className="plan-item-title">{r.favorite ? '★ ' : ''}{r.title}</div>
                        <div className="small muted">{r.style}</div>
                      </div>
                    </button>
                  ))}
                  {matches.length === 0 && <p className="center muted small">No meals match.</p>}
                </div>
              </>
            )}
          </>
        )}
      </div>

      <button className="btn block" disabled={!canSave || busy} onClick={save}>
        {busy ? <span className="spinner" /> : id ? 'Save changes' : 'Add to plan'}
      </button>

      {id && mode === 'recipe' && recipeId && (
        <Link to={`/meals/${recipeId}`} className="btn secondary block">Open recipe</Link>
      )}
      {id && <button className="btn danger block" disabled={busy} onClick={remove}>Remove from plan</button>}
    </div>
  )
}
