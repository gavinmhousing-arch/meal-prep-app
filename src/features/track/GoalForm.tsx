import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { today } from '../plan/dates'
import { getGoal, listWeights, logWeight, saveGoal } from './api'
import {
  ACTIVITY, GOALS, cmToFtIn, ftInToCm, kgToLb, lbToKg, targetsFor,
  type Activity, type Goal, type NutritionGoal, type Sex,
} from './nutrition'

const intOrNull = (s: string) => {
  const n = parseInt(s, 10)
  return Number.isFinite(n) && n >= 0 ? n : null
}
const numOrNull = (s: string) => {
  const n = Number(s.replace(',', '.'))
  return s.trim() && Number.isFinite(n) && n > 0 ? n : null
}

/** Your body stats and goal (private to you). */
export default function GoalForm() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [sex, setSex] = useState<Sex | null>(null)
  const [birthYear, setBirthYear] = useState('')
  const [ft, setFt] = useState('')
  const [inch, setInch] = useState('')
  const [lb, setLb] = useState('')
  const [startLb, setStartLb] = useState<number | null>(null)
  const [activity, setActivity] = useState<Activity>('light')
  const [goal, setGoal] = useState<Goal>('maintain')
  const [ownNumbers, setOwnNumbers] = useState(false)
  const [own, setOwn] = useState({ calories: '', protein: '', carbs: '', fat: '' })
  const [lunchShare, setLunchShare] = useState(45)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([getGoal(), listWeights()])
      .then(([g, weights]) => {
        const latest = weights.at(-1)?.weight_kg ?? g?.weight_kg ?? null
        if (latest) {
          setLb(String(kgToLb(latest)))
          setStartLb(kgToLb(latest))
        }
        if (!g) return
        setSex(g.sex)
        setBirthYear(g.birth_year ? String(g.birth_year) : '')
        if (g.height_cm) {
          const h = cmToFtIn(g.height_cm)
          setFt(String(h.ft))
          setInch(String(h.in))
        }
        setActivity(g.activity)
        setGoal(g.goal)
        setLunchShare(g.lunch_share)
        const c = { calories: g.custom_calories, protein: g.custom_protein, carbs: g.custom_carbs, fat: g.custom_fat }
        setOwnNumbers(Object.values(c).some((v) => v !== null))
        setOwn({
          calories: c.calories?.toString() ?? '',
          protein: c.protein?.toString() ?? '',
          carbs: c.carbs?.toString() ?? '',
          fat: c.fat?.toString() ?? '',
        })
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  const feet = intOrNull(ft)
  const weightLb = numOrNull(lb)
  const draft: Omit<NutritionGoal, 'user_id'> = {
    sex,
    birth_year: intOrNull(birthYear),
    height_cm: feet ? ftInToCm(feet, intOrNull(inch) ?? 0) : null,
    weight_kg: weightLb ? lbToKg(weightLb) : null,
    activity,
    goal,
    custom_calories: ownNumbers ? intOrNull(own.calories) : null,
    custom_protein: ownNumbers ? intOrNull(own.protein) : null,
    custom_carbs: ownNumbers ? intOrNull(own.carbs) : null,
    custom_fat: ownNumbers ? intOrNull(own.fat) : null,
    lunch_share: lunchShare,
  }
  const targets = targetsFor({ ...draft, user_id: '' }, null)
  const calculated = targetsFor({ ...draft, user_id: '', custom_calories: null, custom_protein: null, custom_carbs: null, custom_fat: null }, null)

  async function save() {
    const year = new Date().getFullYear()
    if (draft.birth_year && (draft.birth_year < year - 100 || draft.birth_year > year - 13)) {
      setError('Check your birth year.')
      return
    }
    if (draft.height_cm && (draft.height_cm < 120 || draft.height_cm > 230)) {
      setError('Check your height.')
      return
    }
    if (draft.weight_kg && (draft.weight_kg < 30 || draft.weight_kg > 300)) {
      setError('Check your weight.')
      return
    }
    if (draft.custom_calories !== null && (draft.custom_calories < 800 || draft.custom_calories > 8000)) {
      setError('Your own calories should be between 800 and 8,000.')
      return
    }
    if (!targets) {
      setError('Fill in your details, or type your own calories.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await saveGoal(draft)
      // A changed weight is also logged for today, so the trend starts here.
      if (draft.weight_kg && weightLb !== startLb) await logWeight(today(), draft.weight_kg)
      navigate('/track', { replace: true })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  if (loading) return <div className="app center muted"><span className="spinner" /></div>

  return (
    <div className="app stack">
      <div className="page-header">
        <h1>Your goal</h1>
        <Link to="/track" className="btn ghost">Cancel</Link>
      </div>
      <p className="small muted" style={{ margin: 0 }}>Only you can see this. It sets your daily calories and macros.</p>

      <div className="card stack">
        <div>
          <label>Goal</label>
          <div className="segmented">
            {(Object.keys(GOALS) as Goal[]).map((g) => (
              <button key={g} className={goal === g ? 'active' : ''} onClick={() => setGoal(g)}>{GOALS[g].label}</button>
            ))}
          </div>
        </div>
        <div>
          <label>Sex</label>
          <div className="segmented">
            <button className={sex === 'male' ? 'active' : ''} onClick={() => setSex('male')}>Male</button>
            <button className={sex === 'female' ? 'active' : ''} onClick={() => setSex('female')}>Female</button>
          </div>
        </div>
        <div className="row">
          <div className="grow">
            <label htmlFor="birth-year">Birth year</label>
            <input id="birth-year" type="number" inputMode="numeric" placeholder="e.g. 1995" value={birthYear} onChange={(e) => setBirthYear(e.target.value)} />
          </div>
          <div className="grow">
            <label htmlFor="weight">Weight (lb)</label>
            <input id="weight" type="number" inputMode="decimal" placeholder="e.g. 180" value={lb} onChange={(e) => setLb(e.target.value)} />
          </div>
        </div>
        <div>
          <label htmlFor="height-ft">Height</label>
          <div className="row">
            <input id="height-ft" type="number" inputMode="numeric" placeholder="5" value={ft} onChange={(e) => setFt(e.target.value)} />
            <span className="muted">ft</span>
            <input aria-label="Inches" type="number" inputMode="numeric" placeholder="10" value={inch} onChange={(e) => setInch(e.target.value)} />
            <span className="muted">in</span>
          </div>
        </div>
        <div>
          <label htmlFor="activity">How active are you?</label>
          <select id="activity" value={activity} onChange={(e) => setActivity(e.target.value as Activity)}>
            {(Object.keys(ACTIVITY) as Activity[]).map((a) => (
              <option key={a} value={a}>{ACTIVITY[a].label}: {ACTIVITY[a].hint}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="card stack">
        {targets ? (
          <div>
            <div className="small muted">Your daily targets</div>
            <div className="target-big">{targets.calories.toLocaleString()} cal</div>
            <div className="small">{targets.protein} g protein · {targets.carbs} g carbs · {targets.fat} g fat</div>
            {!ownNumbers && (
              <p className="small muted" style={{ margin: '6px 0 0' }}>
                {goal === 'lose_fat' ? 'About 500 cal a day under what you burn (about 1 lb a week). '
                  : goal === 'build_muscle' ? 'About 300 cal a day over what you burn. ' : 'About what you burn. '}
                Protein {goal === 'maintain' ? '0.8' : '1'} g per lb of body weight. Updates when you log a new weight.
              </p>
            )}
          </div>
        ) : (
          <p className="small muted" style={{ margin: 0 }}>Fill in the details above to see your daily targets.</p>
        )}
        <label className="check-row">
          <input type="checkbox" checked={ownNumbers} onChange={(e) => setOwnNumbers(e.target.checked)} />
          Use my own numbers
        </label>
        {ownNumbers && (
          <div>
            <div className="macro-grid">
              {(['calories', 'protein', 'carbs', 'fat'] as const).map((k) => (
                <div key={k}>
                  <label htmlFor={`own-${k}`} className="small muted">{k === 'calories' ? 'Calories' : `${k[0].toUpperCase()}${k.slice(1)} (g)`}</label>
                  <input
                    id={`own-${k}`}
                    type="number"
                    inputMode="numeric"
                    placeholder={calculated ? String(calculated[k]) : ''}
                    value={own[k]}
                    onChange={(e) => setOwn((o) => ({ ...o, [k]: e.target.value }))}
                  />
                </div>
              ))}
            </div>
            <p className="small muted" style={{ margin: '6px 0 0' }}>Leave any box blank to use the calculated number.</p>
          </div>
        )}
      </div>

      <div className="card">
        <label htmlFor="lunch-share">Lunch / dinner split</label>
        <input id="lunch-share" type="range" min={30} max={70} step={5} value={lunchShare} onChange={(e) => setLunchShare(Number(e.target.value))} />
        <p className="small muted" style={{ margin: '4px 0 0' }}>
          After breakfast and snacks, lunch gets {lunchShare}% and dinner {100 - lunchShare}% of what's left.
          Used for your portions in the meal plan (coming next).
        </p>
      </div>

      {error && <div className="notice error">{error}</div>}
      <button className="btn block" disabled={busy} onClick={save}>{busy ? <span className="spinner" /> : 'Save goal'}</button>
    </div>
  )
}
