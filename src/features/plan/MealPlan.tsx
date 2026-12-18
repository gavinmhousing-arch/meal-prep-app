import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import Thumb from '../../components/Thumb'
import type { Batch, MealSlot, PlanEntry } from '../../lib/types'
import { listBatches, listPlan } from './api'
import { addDays, dayLabel, isISODate, shortMeal, today, weekDays, weekLabel, weekStart } from './dates'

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
  const [entries, setEntries] = useState<PlanEntry[] | null>(null)
  const [batches, setBatches] = useState<Batch[]>([])
  const [error, setError] = useState<string | null>(null)
  const thisWeek = weekStart(today())

  useEffect(() => {
    let current = true
    setEntries(null)
    setError(null)
    listPlan(days[0], days[6])
      .then(async (list) => {
        const ids = Array.from(new Set(list.map((e) => e.batch_id).filter((id): id is string => !!id)))
        const b = await listBatches(ids)
        if (!current) return
        setEntries(list)
        setBatches(b)
      })
      .catch((e) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [days])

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

      {entries && batches.length > 0 && (
        <section className="card plan-day">
          <h3>Cooking this week</h3>
          {batches.map((b) => (
            <div key={b.id} className="batch-row">
              <Thumb src={b.recipe?.thumbnail_url ?? null} style={b.recipe?.style ?? ''} className="plan-thumb" />
              <div className="grow">
                <div className="plan-item-title">{b.recipe?.title ?? 'Meal'}</div>
                <div className="small muted">
                  {b.servings ? `${b.servings} servings` : 'Servings not set'} · {mealsLabel(b.entries?.length ?? 0)}
                </div>
                <div className="small muted">{(b.entries ?? []).map((e) => shortMeal(e.plan_date, e.slot)).join(', ')}</div>
              </div>
            </div>
          ))}
        </section>
      )}

      {entries && days.map((day) => (
        <section key={day} className={`card plan-day ${day === today() ? 'today' : ''}`}>
          <h3>{dayLabel(day)}{day === today() && <span className="tag" style={{ marginLeft: 8 }}>Today</span>}</h3>
          {SLOTS.map((slot) => {
            const items = entries.filter((e) => e.plan_date === day && e.slot === slot.id)
            return (
              <div key={slot.id} className="plan-slot">
                <div className="plan-slot-label">{slot.label}</div>
                <div className="grow">
                  {items.map((e) => (
                    <PlanItem key={e.id} entry={e} week={week} meals={e.batch_id ? mealCount.get(e.batch_id) ?? 1 : 0} />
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

function PlanItem({ entry, week, meals }: { entry: PlanEntry; week: string; meals: number }) {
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
        {entry.batch && meals > 1 && <div className="small muted">From a batch · {mealsLabel(meals)}</div>}
      </div>
    </Link>
  )
}
