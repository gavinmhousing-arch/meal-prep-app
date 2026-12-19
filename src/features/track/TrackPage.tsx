import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { PlanEntry } from '../../lib/types'
import { estimateRecipeMacros } from '../meals/api'
import { listPlan } from '../plan/api'
import { addDays, byMealTime, dayLabel, isISODate, today } from '../plan/dates'
import {
  addFood, countFood, deleteFood, deleteWeight, getGoal, listFood, listPlanMealLogs, listWeights, logWeight,
  recentFoods, setPlanMealServings, updateFood, type FoodEstimate, type FoodLog, type WeightLog,
} from './api'
import { dayTotals, mealTotals, plannedMeals, servingsLabel, type PlannedMeal, type Totals } from './day'
import { GOALS, kgToLb, lbToKg, targetsFor, type NutritionGoal, type Targets } from './nutrition'
import WeightChart from './WeightChart'

const SERVING_CHOICES = [0, 0.5, 1, 1.5, 2]

function macroText(t: Partial<Totals>): string {
  const bits = [`${Math.round(t.calories ?? 0).toLocaleString()} cal`]
  if (t.protein) bits.push(`${Math.round(t.protein)}P`)
  if (t.carbs) bits.push(`${Math.round(t.carbs)}C`)
  if (t.fat) bits.push(`${Math.round(t.fat)}F`)
  return bits.join(' · ')
}

/** The calorie tracker: today's food against your goal, plus weight. Private to you. */
export default function TrackPage() {
  const [params, setParams] = useSearchParams()
  const now = today()
  const date = isISODate(params.get('date')) && params.get('date')! <= now ? params.get('date')! : now

  const [goal, setGoal] = useState<NutritionGoal | null | undefined>(undefined)
  const [weights, setWeights] = useState<WeightLog[]>([])
  const [entries, setEntries] = useState<PlanEntry[]>([])
  const [changes, setChanges] = useState<Map<string, number>>(new Map())
  const [food, setFood] = useState<FoodLog[]>([])
  const [recent, setRecent] = useState<FoodLog[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const estimating = useRef(new Set<string>())
  const [estimatingIds, setEstimatingIds] = useState<Set<string>>(new Set())

  const load = useCallback(async () => {
    try {
      const [g, w, plan, f, r] = await Promise.all([getGoal(), listWeights(), listPlan(date, date), listFood(date), recentFoods()])
      const sorted = [...plan].sort(byMealTime)
      setGoal(g)
      setWeights(w)
      setEntries(sorted)
      setChanges(await listPlanMealLogs(sorted.map((e) => e.id)))
      setFood(f)
      setRecent(r)
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
    setLoading(false)
  }, [date])

  useEffect(() => {
    setLoading(true)
    load()
  }, [load])

  // Planned meals whose recipe has no macros yet: have Claude estimate them (once per recipe).
  useEffect(() => {
    for (const e of entries) {
      const r = e.batch?.recipe
      if (!r || r.macro_calories !== null || !r.ingredients?.length || estimating.current.has(r.id)) continue
      estimating.current.add(r.id)
      setEstimatingIds((s) => new Set(s).add(r.id))
      estimateRecipeMacros(r)
        .then(() => load())
        .catch(() => {})
        .finally(() => setEstimatingIds((s) => {
          const next = new Set(s)
          next.delete(r.id)
          return next
        }))
    }
  }, [entries, load])

  const latestKg = weights.at(-1)?.weight_kg ?? null
  const targets = goal ? targetsFor(goal, latestKg) : null
  const meals = plannedMeals(entries, changes)
  const totals = dayTotals(meals, food)

  async function setServings(m: PlannedMeal, servings: number | null) {
    try {
      await setPlanMealServings(m.entry.id, servings === m.planned ? null : servings)
      setChanges(await listPlanMealLogs(entries.map((e) => e.id)))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="app stack">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <h1>Track</h1>
        <Link to="/track/goal" className="btn ghost">{goal ? 'Goal' : ''}</Link>
      </div>

      <div className="week-nav">
        <button className="icon-btn" aria-label="Previous day" onClick={() => setParams({ date: addDays(date, -1) })}>‹</button>
        <div className="center">
          <div className="week-title">{date === now ? 'Today' : dayLabel(date)}</div>
          {date !== now && <button className="btn ghost small" style={{ padding: 0 }} onClick={() => setParams({})}>Back to today</button>}
        </div>
        <button
          className="icon-btn"
          aria-label="Next day"
          disabled={date >= now}
          style={{ visibility: date >= now ? 'hidden' : undefined }}
          onClick={() => setParams({ date: addDays(date, 1) })}
        >›</button>
      </div>

      {error && <div className="notice error">{error}</div>}
      {loading && goal === undefined ? (
        <div className="center muted"><span className="spinner" /></div>
      ) : (
        <>
          {!targets && (
            <div className="card stack">
              <div>
                <h2 style={{ margin: 0 }}>Set your goal</h2>
                <p className="small muted" style={{ margin: '4px 0 0' }}>
                  A few details (only you can see them) give you daily calorie and macro targets.
                </p>
              </div>
              <Link to="/track/goal" className="btn block">Set my goal</Link>
            </div>
          )}

          <Summary totals={totals} targets={targets} goal={goal ?? null} />

          <div className="card">
            <h2 className="card-title">From the meal plan</h2>
            {meals.length === 0 && (
              <p className="small muted" style={{ margin: 0 }}>
                Nothing planned {date === now ? 'today' : 'this day'}. <Link to={`/plan`}>Open the plan</Link>
              </p>
            )}
            {meals.map((m) => (
              <PlannedRow
                key={m.entry.id}
                meal={m}
                estimatingMacros={Boolean(m.entry.batch?.recipe && estimatingIds.has(m.entry.batch.recipe.id))}
                onServings={(s) => setServings(m, s)}
              />
            ))}
          </div>

          <FoodCard date={date} food={food} recent={recent} onChange={load} onError={setError} />

          <WeightCard weights={weights} date={date} onChange={load} onError={setError} />
        </>
      )}
    </div>
  )
}

function Summary({ totals, targets, goal }: { totals: Totals; targets: Targets | null; goal: NutritionGoal | null }) {
  const left = targets ? targets.calories - totals.calories : null
  return (
    <div className="card stack">
      <div>
        <div className="target-big">
          {totals.calories.toLocaleString()}
          <span className="muted" style={{ fontSize: 17, fontWeight: 500 }}>
            {targets ? ` / ${targets.calories.toLocaleString()} cal` : ' cal'}
          </span>
        </div>
        {left !== null && (
          <div className={`small ${left < 0 ? 'over' : 'muted'}`}>
            {left >= 0 ? `${left.toLocaleString()} cal left` : `${(-left).toLocaleString()} cal over`}
            {goal ? ` · ${GOALS[goal.goal].label}` : ''}
          </div>
        )}
        {targets && <Bar value={totals.calories} target={targets.calories} />}
      </div>
      <div className="macro-bars">
        {(['protein', 'carbs', 'fat'] as const).map((k) => (
          <div key={k}>
            <div className="small"><b>{totals[k]}</b>{targets ? ` / ${targets[k]}` : ''} g</div>
            <div className="small muted">{k[0].toUpperCase() + k.slice(1)}</div>
            {targets && <Bar value={totals[k]} target={targets[k]} />}
          </div>
        ))}
      </div>
    </div>
  )
}

function Bar({ value, target }: { value: number; target: number }) {
  const pct = target > 0 ? Math.min(100, (value / target) * 100) : 0
  return (
    <div className="bar" role="presentation">
      <div className={`bar-fill ${value > target * 1.05 ? 'over' : ''}`} style={{ width: `${pct}%` }} />
    </div>
  )
}

function PlannedRow({ meal, estimatingMacros, onServings }: {
  meal: PlannedMeal
  estimatingMacros: boolean
  onServings: (s: number | null) => void
}) {
  const [open, setOpen] = useState(false)
  const t = mealTotals(meal)
  const recipe = meal.entry.batch?.recipe
  return (
    <div className="track-row">
      <button className="track-row-main" onClick={() => setOpen(!open)}>
        <span className="slot-label">{meal.entry.slot === 'lunch' ? 'Lunch' : 'Dinner'}</span>
        <span className="grow">
          <span className="plan-item-title">{meal.title}</span>
          <span className="small muted" style={{ display: 'block' }}>
            {servingsLabel(meal.eaten)}{meal.changed ? '' : ' · as planned'}
            {meal.eaten > 0 && (t
              ? ` · ${macroText(t)}${meal.estimated ? ' (est.)' : ''}`
              : estimatingMacros ? ' · estimating macros…' : ' · not counted')}
          </span>
        </span>
        <span className="muted">{open ? '⌃' : '⌄'}</span>
      </button>
      {open && (
        <div className="track-row-edit">
          <div className="small muted">How much did you eat?</div>
          <div className="segmented">
            {SERVING_CHOICES.map((s) => (
              <button key={s} className={meal.eaten === s ? 'active' : ''} onClick={() => onServings(s)}>
                {s === 0 ? 'Skip' : servingsLabel(s).replace(/ servings?/, '')}
              </button>
            ))}
          </div>
          {!t && !estimatingMacros && (
            <p className="small muted" style={{ margin: 0 }}>
              {recipe
                ? <>This meal has no macros yet. <Link to={`/meals/${recipe.id}/edit`}>Add them on the meal</Link>.</>
                : 'Not from a recipe, so it isn’t counted. Log it under breakfast & snacks instead.'}
            </p>
          )}
          {meal.estimated && t && recipe && (
            <p className="small muted" style={{ margin: 0 }}>
              Macros are estimated. <Link to={`/meals/${recipe.id}`}>Check them on the meal</Link>.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function FoodCard({ date, food, recent, onChange, onError }: {
  date: string
  food: FoodLog[]
  recent: FoodLog[]
  onChange: () => Promise<void>
  onError: (e: string | null) => void
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<(FoodEstimate & { edited: boolean }) | null>(null)
  const [editing, setEditing] = useState<string | null>(null)

  async function count() {
    if (!text.trim()) return
    setBusy(true)
    onError(null)
    try {
      setPreview({ ...(await countFood(text.trim())), edited: false })
    } catch (e) {
      onError((e as Error).message)
    }
    setBusy(false)
  }

  async function logPreview() {
    if (!preview) return
    setBusy(true)
    try {
      await addFood({
        log_date: date,
        description: preview.summary || text.trim(),
        calories: Math.round(preview.calories),
        protein: preview.protein_g,
        carbs: preview.carbs_g,
        fat: preview.fat_g,
        estimated: !preview.edited,
      })
      setPreview(null)
      setText('')
      await onChange()
    } catch (e) {
      onError((e as Error).message)
    }
    setBusy(false)
  }

  async function logAgain(f: FoodLog) {
    try {
      await addFood({ log_date: date, description: f.description, calories: f.calories, protein: f.protein, carbs: f.carbs, fat: f.fat, estimated: f.estimated })
      await onChange()
    } catch (e) {
      onError((e as Error).message)
    }
  }

  const setNum = (k: 'calories' | 'protein_g' | 'carbs_g' | 'fat_g', v: string) =>
    setPreview((p) => p && { ...p, [k]: Math.max(0, Number(v) || 0), edited: true })

  return (
    <div className="card stack">
      <h2 className="card-title" style={{ margin: 0 }}>Breakfast & snacks</h2>
      {food.map((f) => (editing === f.id
        ? <FoodEdit key={f.id} food={f} onDone={async () => { setEditing(null); await onChange() }} onError={onError} />
        : (
          <button key={f.id} className="food-row" onClick={() => setEditing(f.id)}>
            <span className="grow">
              <span>{f.description}</span>
              <span className="small muted" style={{ display: 'block' }}>
                {macroText({ calories: f.calories, protein: f.protein ?? 0, carbs: f.carbs ?? 0, fat: f.fat ?? 0 })}
                {f.estimated ? ' (est.)' : ''}
              </span>
            </span>
            <span className="muted small">Edit</span>
          </button>
        )))}

      {preview ? (
        <div className="food-preview stack">
          <div><b>{preview.summary}</b></div>
          <div className="macro-grid">
            {([['calories', 'Cal'], ['protein_g', 'Protein'], ['carbs_g', 'Carbs'], ['fat_g', 'Fat']] as const).map(([k, label]) => (
              <div key={k}>
                <label className="small muted" htmlFor={`pv-${k}`}>{label}</label>
                <input id={`pv-${k}`} type="number" inputMode="decimal" value={preview[k]} onChange={(e) => setNum(k, e.target.value)} />
              </div>
            ))}
          </div>
          {preview.assumptions.length > 0 && (
            <p className="small muted" style={{ margin: 0 }}>Assumed: {preview.assumptions.join('; ')}. Fix the numbers if that's off.</p>
          )}
          <div className="row">
            <button className="btn secondary grow" onClick={() => setPreview(null)}>Cancel</button>
            <button className="btn grow" disabled={busy} onClick={logPreview}>{busy ? <span className="spinner" /> : 'Log it'}</button>
          </div>
        </div>
      ) : (
        <div className="stack">
          <textarea
            placeholder="What did you eat? e.g. 2 eggs, toast with butter, coffee with milk"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={2}
          />
          <button className="btn block" disabled={busy || !text.trim()} onClick={count}>
            {busy ? <><span className="spinner" /> Counting…</> : 'Count it'}
          </button>
          {recent.length > 0 && (
            <div>
              <div className="small muted">Log again</div>
              <div className="chips" style={{ marginTop: 6, marginBottom: 0 }}>
                {recent.map((f) => (
                  <button key={f.id} className="chip" onClick={() => logAgain(f)}>
                    {f.description.length > 32 ? f.description.slice(0, 30) + '…' : f.description} · {f.calories}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function FoodEdit({ food, onDone, onError }: { food: FoodLog; onDone: () => Promise<void>; onError: (e: string | null) => void }) {
  const [desc, setDesc] = useState(food.description)
  const [vals, setVals] = useState({
    calories: String(food.calories), protein: String(food.protein ?? ''), carbs: String(food.carbs ?? ''), fat: String(food.fat ?? ''),
  })
  const n = (s: string) => (s.trim() === '' ? null : Math.max(0, Number(s) || 0))

  async function save() {
    try {
      const changed = vals.calories !== String(food.calories) || vals.protein !== String(food.protein ?? '') ||
        vals.carbs !== String(food.carbs ?? '') || vals.fat !== String(food.fat ?? '')
      await updateFood(food.id, {
        description: desc.trim() || food.description,
        calories: Math.round(n(vals.calories) ?? 0),
        protein: n(vals.protein),
        carbs: n(vals.carbs),
        fat: n(vals.fat),
        estimated: food.estimated && !changed,
      })
      await onDone()
    } catch (e) {
      onError((e as Error).message)
    }
  }

  async function remove() {
    try {
      await deleteFood(food.id)
      await onDone()
    } catch (e) {
      onError((e as Error).message)
    }
  }

  return (
    <div className="food-preview stack">
      <input value={desc} onChange={(e) => setDesc(e.target.value)} aria-label="What you ate" />
      <div className="macro-grid">
        {(['calories', 'protein', 'carbs', 'fat'] as const).map((k) => (
          <div key={k}>
            <label className="small muted" htmlFor={`ed-${k}`}>{k === 'calories' ? 'Cal' : k[0].toUpperCase() + k.slice(1)}</label>
            <input id={`ed-${k}`} type="number" inputMode="decimal" value={vals[k]} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} />
          </div>
        ))}
      </div>
      <div className="row">
        <button className="btn ghost" style={{ color: 'var(--color-danger)' }} onClick={remove}>Delete</button>
        <span className="grow" />
        <button className="btn secondary" onClick={() => onDone()}>Cancel</button>
        <button className="btn" onClick={save}>Save</button>
      </div>
    </div>
  )
}

function WeightCard({ weights, date, onChange, onError }: {
  weights: WeightLog[]
  date: string
  onChange: () => Promise<void>
  onError: (e: string | null) => void
}) {
  const onDay = weights.find((w) => w.logged_on === date)
  const [lb, setLb] = useState('')
  const latest = weights.at(-1)
  const recent = weights.filter((w) => w.logged_on >= addDays(today(), -90))

  async function save() {
    const v = Number(lb.replace(',', '.'))
    if (!Number.isFinite(v) || v < 66 || v > 660) {
      onError('Enter your weight in pounds.')
      return
    }
    try {
      await logWeight(date, lbToKg(v))
      setLb('')
      await onChange()
    } catch (e) {
      onError((e as Error).message)
    }
  }

  return (
    <div className="card stack">
      <div className="row">
        <h2 className="card-title grow" style={{ margin: 0 }}>Weight</h2>
        {latest && <span className="small muted">Latest: {kgToLb(latest.weight_kg)} lb</span>}
      </div>
      <WeightChart weights={recent} />
      {weights.length === 1 && <p className="small muted" style={{ margin: 0 }}>Log again another day to see your trend.</p>}
      {onDay ? (
        <div className="row">
          <span className="grow">{date === today() ? 'Today' : dayLabel(date)}: <b>{kgToLb(onDay.weight_kg)} lb</b></span>
          <button className="btn ghost small" onClick={() => deleteWeight(date).then(onChange).catch((e) => onError(e.message))}>Remove</button>
        </div>
      ) : (
        <div className="row">
          <input type="number" inputMode="decimal" placeholder="Weight (lb)" value={lb} onChange={(e) => setLb(e.target.value)} />
          <button className="btn secondary" disabled={!lb.trim()} onClick={save}>Log</button>
        </div>
      )}
    </div>
  )
}
