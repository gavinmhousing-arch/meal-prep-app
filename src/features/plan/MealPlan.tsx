import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import Thumb from '../../components/Thumb'
import type { MealSlot, PlanEntry } from '../../lib/types'
import { styleEmoji } from '../meals/styles'
import { listPlan } from './api'
import { addDays, dayLabel, isISODate, today, weekDays, weekLabel, weekStart } from './dates'

export const SLOTS: { id: MealSlot; label: string }[] = [
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
]

export default function MealPlan() {
  const [params, setParams] = useSearchParams()
  const week = weekStart(isISODate(params.get('week')) ? params.get('week')! : today())
  const days = useMemo(() => weekDays(week), [week])
  const [entries, setEntries] = useState<PlanEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const thisWeek = weekStart(today())

  useEffect(() => {
    setEntries(null)
    setError(null)
    listPlan(days[0], days[6]).then(setEntries).catch((e) => setError(e.message))
  }, [days])

  function goTo(start: string) {
    setParams(start === thisWeek ? {} : { week: start }, { replace: true })
  }

  const planned = entries?.length ?? 0

  return (
    <div className="app">
      <div className="page-header">
        <h1>Meal plan</h1>
        {entries && <span className="muted small">{planned} planned</span>}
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

      {entries && days.map((day) => (
        <section key={day} className={`card plan-day ${day === today() ? 'today' : ''}`}>
          <h3>{dayLabel(day)}{day === today() && <span className="tag" style={{ marginLeft: 8 }}>Today</span>}</h3>
          {SLOTS.map((slot) => {
            const items = entries.filter((e) => e.plan_date === day && e.slot === slot.id)
            return (
              <div key={slot.id} className="plan-slot">
                <div className="plan-slot-label">{slot.label}</div>
                <div className="grow">
                  {items.map((e) => <PlanItem key={e.id} entry={e} week={week} />)}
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

function PlanItem({ entry, week }: { entry: PlanEntry; week: string }) {
  const title = entry.recipe?.title ?? entry.label ?? 'Meal'
  return (
    <Link to={`/plan/entry/${entry.id}?week=${week}`} className="plan-item">
      {entry.recipe ? (
        <Thumb src={entry.recipe.thumbnail_url} style={entry.recipe.style} className="plan-thumb" />
      ) : (
        <div className="plan-thumb">{entry.recipe_id ? styleEmoji('') : '📝'}</div>
      )}
      <div className="grow">
        <div className="plan-item-title">{title}</div>
        {entry.servings && <div className="small muted">{entry.servings} serving{entry.servings === 1 ? '' : 's'}</div>}
      </div>
    </Link>
  )
}
