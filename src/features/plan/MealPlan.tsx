import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import Thumb from '../../components/Thumb'
import { useSession } from '../../lib/session'
import type { Batch, MealSlot, PlanEntry } from '../../lib/types'
import { macroLine, perContainer } from '../meals/macros'
import { estLabel } from '../meals/servings'
import { applyPlan, listBatchesForWeeks, listPlan } from './api'
import { addDays, dayLabel, isISODate, shortMeal, today, weekDays, weekLabel, weekStart } from './dates'
import { mealsFor, planWeek } from './planner'
import { batchStorage, storageFor, type Storage } from './storage'

export const SLOTS: { id: MealSlot; label: string }[] = [
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
]

export function mealsLabel(n: number): string {
  return `${n} meal${n === 1 ? '' : 's'}`
}

export default function MealPlan() {
  const [params, setParams] = useSearchParams()
  const week = weekStart(isISODate(params.get('week')) ? params.get('week')! : today())
  const days = useMemo(() => weekDays(week), [week])
  const { household, members } = useSession()
  const people = Math.max(1, members.length)
  const [entries, setEntries] = useState<PlanEntry[] | null>(null)
  const [batches, setBatches] = useState<Batch[]>([])
  const [error, setError] = useState<string | null>(null)
  const [planning, setPlanning] = useState(false)
  const [planNote, setPlanNote] = useState<string | null>(null)
  const thisWeek = weekStart(today())

  const load = useCallback(async () => {
    const list = await listPlan(days[0], days[6])
    const ids = list.map((e) => e.batch_id).filter((id): id is string => !!id)
    // Next week's batches too: one may be cooked, or need thawing, on this week's last days.
    const b = await listBatchesForWeeks(days[0], addDays(days[0], 7), ids)
    return { list, b }
  }, [days])

  useEffect(() => {
    let current = true
    setEntries(null)
    setError(null)
    setPlanNote(null)
    load()
      .then(({ list, b }) => {
        if (!current) return
        setEntries(list)
        setBatches(b)
      })
      .catch((e) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [load])

  async function planMyWeek() {
    if (!household || !entries) return
    setPlanning(true)
    setError(null)
    try {
      const result = planWeek({
        batches: weekBatches.filter((b) => b.week_start === week).map((b) => ({
          id: b.id,
          servings: b.servings,
          cook_date: b.cook_date,
          elsewhere: (b.entries ?? []).filter((e) => !days.includes(e.plan_date)).length,
        })),
        entries,
        days,
        today: today(),
        people,
      })
      await applyPlan(household.id, result.remove, result.add)
      const { list, b } = await load()
      setEntries(list)
      setBatches(b)
      const missed = Object.entries(result.unplaced)
        .map(([id, n]) => `${b.find((x) => x.id === id)?.recipe?.title ?? 'A meal'} (${mealsLabel(n)})`)
      setPlanNote(
        (result.add.length ? `Planned ${mealsLabel(result.add.length)}.` : 'Nothing new to place.') +
          (missed.length ? ` No open slots left for: ${missed.join(', ')}.` : ''),
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPlanning(false)
    }
  }

  const weekOver = days[6] < today()

  // "This week's meals": batches for this week, or on one of its days.
  const inWeek = new Set(entries?.map((e) => e.batch_id))
  const weekBatches = batches.filter((b) => b.week_start === week || inWeek.has(b.id))

  // Cook and thaw reminders, by day.
  const storage = batches.map((b) => ({ b, ...batchStorage(b) }))
  const cookOn = (day: string) => storage.filter((x) => x.cook === day)
  const thawFor = (day: string) =>
    storage.flatMap((x) => x.frozen.filter((m) => m.plan_date === addDays(day, 1)).map((m) => ({ b: x.b, meal: m })))
  const mealStorage = new Map<string, Storage>()
  for (const x of storage) for (const m of x.b.entries ?? []) mealStorage.set(m.id, storageFor(m.plan_date, x.cook, x.b.fridge_days))

  function goTo(start: string) {
    setParams(start === thisWeek ? {} : { week: start }, { replace: true })
  }

  const mealCount = new Map(batches.map((b) => [b.id, b.entries?.length ?? 0]))

  return (
    <div className="app">
      <div className="page-header">
        <h1>Meal plan</h1>
        {entries && <span className="muted small">{mealsLabel(entries.length)} planned</span>}
      </div>

      <div className="week-nav">
        <button className="icon-btn" aria-label="Previous week" onClick={() => goTo(addDays(week, -7))}>‹</button>
        <div className="center">
          <div className="week-title">{weekLabel(week)}</div>
          {week === thisWeek ? (
            <div className="small muted">This week</div>
          ) : (
            <button className="btn ghost small" style={{ padding: 0 }} onClick={() => goTo(thisWeek)}>Back to this week</button>
          )}
        </div>
        <button className="icon-btn" aria-label="Next week" onClick={() => goTo(addDays(week, 7))}>›</button>
      </div>

      {error && <div className="notice error">{error}</div>}
      {!entries && !error && <p className="center muted"><span className="spinner" /></p>}

      {entries && (
        <section className="card plan-day">
          <h3>This week’s meals</h3>
          {weekBatches.length === 0 && (
            <p className="small muted" style={{ margin: '4px 0 8px' }}>
              Add the meals you’re cooking this week and how many servings each makes, then tap Plan my week.
            </p>
          )}
          {weekBatches.map((b) => {
            const placed = b.entries?.length ?? 0
            const wanted = mealsFor(b.servings, people)
            const container = b.recipe ? perContainer(b.recipe) : null
            return (
              <Link key={b.id} to={`/plan/batch/${b.id}`} className="batch-row">
                <Thumb src={b.recipe?.thumbnail_url ?? null} style={b.recipe?.style ?? ''} className="plan-thumb" />
                <div className="grow">
                  <div className="plan-item-title">{b.recipe?.title ?? 'Meal'}</div>
                  <div className="small muted">
                    {b.servings ? `${b.servings} servings · ${mealsLabel(wanted)}` : 'Servings not set'}
                    {b.recipe?.est_servings ? ` · recipe makes ${estLabel(b.recipe.est_servings)} (est.)` : ''}
                    {placed > 0 && ` · on ${shortMealsList(b)}`}
                  </div>
                  {container && (
                    <div className="small muted">
                      Per serving{container.exact ? '' : ' (est.)'}: {macroLine(container.macros)}
                    </div>
                  )}
                  {b.servings && placed < wanted && <div className="small batch-status">{wanted - placed} not on the plan yet</div>}
                  {b.servings && placed > wanted && (
                    <div className="small batch-status warn">On {mealsLabel(placed)}, but only makes {mealsLabel(wanted)}</div>
                  )}
                </div>
                <span className="muted">›</span>
              </Link>
            )
          })}
          <div className="row" style={{ marginTop: 10 }}>
            <Link to={`/plan/batch/new?week=${week}`} className="btn secondary grow">+ Add a meal</Link>
            {!weekOver && (
              <button className="btn grow" disabled={planning || weekBatches.length === 0} onClick={planMyWeek}>
                {planning ? <span className="spinner" /> : 'Plan my week'}
              </button>
            )}
          </div>
          {planNote && <div className="notice" style={{ marginTop: 10, background: 'var(--color-primary-soft)' }}>{planNote}</div>}
        </section>
      )}

      {entries && days.map((day) => (
        <section key={day} className={`card plan-day ${day === today() ? 'today' : ''}`}>
          <h3>{dayLabel(day)}{day === today() && <span className="tag" style={{ marginLeft: 8 }}>Today</span>}</h3>
          {cookOn(day).map(({ b, frozen }) => (
            <Link key={b.id} to={`/plan/batch/${b.id}`} className="reminder cook">
              🔪 <span>
                <strong>Cook {b.recipe?.title ?? 'meal'}</strong>
                {b.servings ? ` · ${b.servings} servings` : ''}
                {frozen.length > 0 && (
                  <> · freeze {frozen.length} {frozen.length === 1 ? 'portion' : 'portions'} for {frozen.map((m) => shortMeal(m.plan_date, m.slot)).join(', ')}</>
                )}
              </span>
            </Link>
          ))}
          {thawFor(day).map(({ b, meal }) => (
            <div key={meal.id} className="reminder thaw">
              ❄️ <span>Tonight: move <strong>{b.recipe?.title ?? 'meal'}</strong> from the freezer to the fridge for tomorrow’s {meal.slot}</span>
            </div>
          ))}
          {SLOTS.map((slot) => {
            const items = entries.filter((e) => e.plan_date === day && e.slot === slot.id)
            return (
              <div key={slot.id} className="plan-slot">
                <div className="plan-slot-label">{slot.label}</div>
                <div className="grow">
                  {items.map((e) => (
                    <PlanItem
                      key={e.id}
                      entry={e}
                      week={week}
                      meals={e.batch_id ? mealCount.get(e.batch_id) ?? 1 : 0}
                      storage={mealStorage.get(e.id)}
                    />
                  ))}
                  <Link to={`/plan/add?date=${day}&slot=${slot.id}`} className="plan-add">+ Add</Link>
                </div>
              </div>
            )
          })}
        </section>
      ))}
    </div>
  )
}

function shortMealsList(b: Batch): string {
  const list = (b.entries ?? []).map((e) => shortMeal(e.plan_date, e.slot))
  return list.length > 3 ? `${list.slice(0, 3).join(', ')} +${list.length - 3}` : list.join(', ')
}

function PlanItem({ entry, week, meals, storage }: { entry: PlanEntry; week: string; meals: number; storage?: Storage }) {
  const recipe = entry.batch?.recipe
  return (
    <Link to={`/plan/entry/${entry.id}?week=${week}`} className="plan-item">
      {recipe ? (
        <Thumb src={recipe.thumbnail_url} style={recipe.style} className="plan-thumb" />
      ) : (
        <div className="plan-thumb">📝</div>
      )}
      <div className="grow">
        <div className="plan-item-title">{recipe?.title ?? entry.label ?? 'Meal'}</div>
        {entry.batch && meals > 1 && storage !== 'frozen' && <div className="small muted">From a batch · {mealsLabel(meals)}</div>}
        {storage === 'frozen' && <div className="small frozen">❄️ From the freezer</div>}
        {storage === 'before-cooking' && <div className="small batch-status warn">Planned before its cook day</div>}
      </div>
    </Link>
  )
}
