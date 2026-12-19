import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import Thumb from '../../components/Thumb'
import { useSession } from '../../lib/session'
import type { Recipe } from '../../lib/types'
import { deleteRecipe, getRecipe, refreshEstimate, updateRecipe } from './api'
import { recipeMacros } from './macros'
import { estLabel, needsEstimate } from './servings'
import { PLATFORM_LABEL } from './styles'

export default function MealDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { members } = useSession()
  const [recipe, setRecipe] = useState<Recipe | null | undefined>(undefined)
  const [checked, setChecked] = useState<Set<number>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [estimating, setEstimating] = useState(false)
  const [estimateError, setEstimateError] = useState<string | null>(null)
  const location = useLocation()
  const askedToEstimate = Boolean((location.state as { estimate?: boolean } | null)?.estimate)

  async function estimate(r: Recipe) {
    setEstimating(true)
    setEstimateError(null)
    try {
      setRecipe(await refreshEstimate(r))
    } catch (e) {
      setEstimateError((e as Error).message)
    }
    setEstimating(false)
  }

  useEffect(() => {
    if (!id) return
    getRecipe(id)
      .then((r) => {
        setRecipe(r)
        // Just saved with new or changed ingredients: estimate servings again.
        if (r && askedToEstimate && needsEstimate(r)) estimate(r)
      })
      .catch((e) => setError(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  if (error) return <div className="app"><div className="notice error">{error}</div></div>
  if (recipe === undefined) return <div className="app center muted"><span className="spinner" /></div>
  if (recipe === null) {
    return (
      <div className="app empty">
        <h2>Meal not found</h2>
        <Link to="/" className="btn">Back to meals</Link>
      </div>
    )
  }

  const addedBy = members.find((m) => m.id === recipe.added_by)?.display_name

  async function toggleFavorite() {
    if (!recipe) return
    const updated = await updateRecipe(recipe.id, { favorite: !recipe.favorite })
    setRecipe(updated)
  }

  async function remove() {
    if (!recipe || !confirm(`Delete "${recipe.title}"? This removes it for both of you.`)) return
    await deleteRecipe(recipe.id)
    navigate('/', { replace: true })
  }

  function toggle(i: number) {
    setChecked((prev) => {
      const next = new Set(prev)
      if (next.has(i)) next.delete(i)
      else next.add(i)
      return next
    })
  }

  const macros = recipeMacros(recipe)

  return (
    <div className="app stack">
      <div className="page-header">
        <Link to="/" className="btn ghost" style={{ paddingLeft: 0 }}>‹ Meals</Link>
        <div className="row">
          <button className="icon-btn" aria-label="Favorite" onClick={toggleFavorite} style={{ color: recipe.favorite ? 'var(--color-accent)' : undefined }}>
            {recipe.favorite ? '★' : '☆'}
          </button>
          <Link to={`/meals/${recipe.id}/edit`} className="btn secondary">Edit</Link>
        </div>
      </div>

      {recipe.thumbnail_url && (
        <Thumb src={recipe.thumbnail_url} style={recipe.style} className="hero meal-card-hero" />
      )}

      <div>
        <h1>{recipe.title}</h1>
        <div className="row wrap">
          <span className="tag">{recipe.style}</span>
          {recipe.servings && <span className="muted small">🍽 Recipe says {recipe.servings}</span>}
          {recipe.est_servings && !estimating && (
            <span className="small est-servings">{estLabel(recipe.est_servings)} meal-prep servings (est.)</span>
          )}
          {estimating && <span className="small muted"><span className="spinner" style={{ width: 12, height: 12 }} /> Estimating servings…</span>}
          {recipe.prep_time && <span className="muted small">⏱ {recipe.prep_time}</span>}
        </div>
        {!estimating && needsEstimate(recipe) && (
          <button className="btn ghost small" style={{ padding: '4px 0' }} onClick={() => estimate(recipe)}>
            {recipe.est_servings ? 'Ingredients changed: estimate servings again' : 'Estimate servings from the ingredients'}
          </button>
        )}
        {estimateError && <div className="notice error">{estimateError}</div>}
        {macros ? (
          <div className="macros">
            <div className="small muted">
              Macros per serving{recipe.servings ? ` (recipe says ${recipe.servings})` : ''}
              {recipe.macros_estimated && <> · <span className="est-servings">estimated</span></>}
            </div>
            <div className="macro-chips">
              {macros.calories !== null && <span><b>{macros.calories.toLocaleString()}</b> cal</span>}
              {macros.protein !== null && <span><b>{macros.protein}</b> g protein</span>}
              {macros.carbs !== null && <span><b>{macros.carbs}</b> g carbs</span>}
              {macros.fat !== null && <span><b>{macros.fat}</b> g fat</span>}
            </div>
          </div>
        ) : (
          <Link to={`/meals/${recipe.id}/edit`} className="small" style={{ display: 'inline-block', marginTop: 6 }}>+ Add macros</Link>
        )}
        <p className="small muted" style={{ marginTop: 8 }}>
          {PLATFORM_LABEL[recipe.platform]}{recipe.author ? ` · ${recipe.author}` : ''}{addedBy ? ` · saved by ${addedBy}` : ''}
        </p>
        {recipe.source_url && (
          <a href={recipe.source_url} target="_blank" rel="noreferrer" className="btn secondary block">
            Open original {recipe.platform === 'website' ? 'recipe' : 'video'} ↗
          </a>
        )}
      </div>

      <Link to={`/plan/add?recipe=${recipe.id}`} className="btn block">🗓️ Add to meal plan</Link>

      <div className="card">
        <h2>Ingredients</h2>
        {recipe.ingredients.length ? (
          <ul className="ingredients">
            {recipe.ingredients.map((item, i) => (
              <li key={i} className={checked.has(i) ? 'done' : ''} onClick={() => toggle(i)}>
                <input type="checkbox" checked={checked.has(i)} readOnly />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">No ingredients yet. Tap Edit to add them.</p>
        )}
      </div>

      <div className="card">
        <h2>Steps</h2>
        {recipe.instructions.length ? (
          <ol className="steps">
            {recipe.instructions.map((s, i) => <li key={i}>{s}</li>)}
          </ol>
        ) : (
          <p className="muted small">No steps yet. Watch the original, or tap Edit to add them.</p>
        )}
      </div>

      {recipe.notes && (
        <div className="card">
          <h2>Notes</h2>
          <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{recipe.notes}</p>
        </div>
      )}

      <button className="btn danger block" onClick={remove}>Delete meal</button>
    </div>
  )
}
